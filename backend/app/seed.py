"""Seed the admin user on first start. Password from ADMIN_PASSWORD env var.

Also seeds real opportunities on first start (only when the Opportunity
table is empty) from the live funding sources — never invented data.
Seeded rows are marked in the existing ``note`` field ("Seeded on <date>
from live sources") rather than a new ``seeded_on`` column: adding a
column would need a migration for SQLite/Postgres databases created by
earlier builds, and ``create_all`` does not add columns to existing
tables, so the note field is the safe marker.
"""
import logging
import os
import sys
import time
from datetime import date

from sqlalchemy.orm import Session

from app.clients import make_client, search_grants_gov, search_nih, search_nsf
from app.config import ADMIN_EMAIL, ADMIN_PASSWORD
from app.dedupe import is_duplicate_opportunity
from app.models import Opportunity, User
from app.security import hash_password

log = logging.getLogger("research_grant.seed")

SEED_KEYWORD_SETS = ["artificial intelligence", "research grants"]
SEED_PER_SOURCE_LIMIT = 5
SEED_WALL_CLOCK_BUDGET_S = 20.0
SEED_REQUEST_TIMEOUT_S = 5.0


def seed_admin(db: Session) -> None:
    existing = db.query(User).filter(User.email == ADMIN_EMAIL).first()
    if existing:
        return
    admin = User(
        name="ResearchHub Admin",
        email=ADMIN_EMAIL,
        password_hash=hash_password(ADMIN_PASSWORD),
        is_admin=True,
    )
    db.add(admin)
    db.commit()


def _running_under_pytest() -> bool:
    """True when the test suite is running — the suite must never hit the
    network for seeding. pytest sets PYTEST_CURRENT_TEST while a test
    runs, but at collection time (when conftest imports seed_all) it is
    not set yet, so also check whether pytest is loaded at all."""
    return bool(os.environ.get("PYTEST_CURRENT_TEST")) or "pytest" in sys.modules


def seed_opportunities(db: Session) -> int:
    """Fetch live funding opportunities and store them, once.

    Runs only when the Opportunity table is empty. Returns the number of
    real opportunities stored. Never invents data: a source that fails
    (or returns nothing) contributes nothing and only a warning is
    logged; if the whole fetch returns nothing, nothing is seeded.
    Total wall-clock budget is ~20 seconds and each request is capped
    at a short timeout, so startup is never blocked for long.
    """
    if _running_under_pytest():
        return 0
    if db.query(Opportunity).count() > 0:
        return 0
    started = time.monotonic()
    today = date.today().isoformat()
    collected: list[dict] = []
    try:
        client = make_client()
    except Exception as exc:  # noqa: BLE001 - seeding must never break startup
        log.warning("opportunity seeding skipped: could not build HTTP client: %s", exc)
        return 0
    try:
        budget_exceeded = False
        for keywords in SEED_KEYWORD_SETS:
            if budget_exceeded:
                break
            for fn in (search_nsf, search_nih, search_grants_gov):
                elapsed = time.monotonic() - started
                if elapsed > SEED_WALL_CLOCK_BUDGET_S:
                    log.warning("opportunity seeding stopped: %.0fs budget reached",
                                SEED_WALL_CLOCK_BUDGET_S)
                    budget_exceeded = True
                    break
                # Shrink the per-request timeout as the budget runs out so
                # the total stays near ~20s even if sources hang.
                client.timeout = max(
                    1.0, min(SEED_REQUEST_TIMEOUT_S, SEED_WALL_CLOCK_BUDGET_S - elapsed))
                try:
                    items, st = fn(keywords, SEED_PER_SOURCE_LIMIT, client=client)
                except Exception as exc:  # noqa: BLE001 - one source must not crash seeding
                    log.warning("opportunity seeding: %s failed for %r: %s",
                                fn.__name__, keywords, exc)
                    continue
                if st["status"] != "ok":
                    log.warning("opportunity seeding: %s for %r: %s",
                                fn.__name__, keywords, st.get("reason"))
                    continue
                for item in items:
                    if item.get("title") and item.get("source_url") \
                            and not is_duplicate_opportunity(item, collected):
                        collected.append(item)
    finally:
        client.close()
    if not collected:
        log.warning("opportunity seeding: live fetch returned no opportunities; seeding nothing")
        return 0
    stored = 0
    for item in collected:
        existing = db.query(Opportunity).filter(
            Opportunity.source == item["source"],
            Opportunity.external_id == item["external_id"]).first()
        if existing:
            continue
        opp = Opportunity(
            source=item["source"], external_id=item["external_id"],
            title=item.get("title") or "(untitled)",
            type=item.get("type") or "funding",
            description=item.get("description"), funder=item.get("funder"),
            country=item.get("country"),
            amount=str(item.get("amount")) if item.get("amount") else None,
            deadline=item.get("deadline"), source_url=item["source_url"],
            verified_at=item.get("verified_at") or today,
            is_link_out=item.get("is_link_out", False),
            note=f"Seeded on {today} from live sources",
            requirements=item.get("requirements") or {},
            raw_payload=item.get("raw_payload") or {},
        )
        db.add(opp)
        stored += 1
    db.commit()
    log.info("opportunity seeding: stored %d real opportunities", stored)
    return stored


def seed_all(db: Session) -> None:
    seed_admin(db)
    seed_opportunities(db)
