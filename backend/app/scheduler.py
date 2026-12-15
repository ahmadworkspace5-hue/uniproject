"""In-process deadline reminders (APScheduler, no Redis required).

Every hour the scheduler checks for deadlines due within 7 days that have
not been reminded yet, logs them, and marks reminder_sent. Nothing is
emailed unless SMTP is configured — and even then only after the user
explicitly approves sending (there is no automatic send path).

Redis upgrade (optional): replace BackgroundScheduler with a Redis-backed
job store if the app is ever run on multiple workers. Not needed for a
single-process deployment on an ordinary laptop.
"""
import logging
from datetime import date, timedelta

from apscheduler.schedulers.background import BackgroundScheduler

from app.database import SessionLocal
from app.models import Deadline

log = logging.getLogger("research_grant.scheduler")
scheduler = BackgroundScheduler()


def check_deadlines() -> int:
    """Log reminders for deadlines due within 7 days. Returns count reminded."""
    db = SessionLocal()
    try:
        today = date.today()
        horizon = (today + timedelta(days=7)).isoformat()
        due = db.query(Deadline).filter(
            Deadline.reminder_sent.is_(False),
            Deadline.due_date >= today.isoformat(),
            Deadline.due_date <= horizon,
        ).all()
        for d in due:
            log.info("Reminder: deadline '%s' is due on %s (user %s)",
                     d.title, d.due_date, d.user_id)
            d.reminder_sent = True
        db.commit()
        return len(due)
    finally:
        db.close()


def start_scheduler() -> None:
    if not scheduler.running:
        scheduler.add_job(check_deadlines, "interval", hours=1, id="deadline_reminders")
        scheduler.start()
        log.info("deadline reminder scheduler started (hourly check)")


def stop_scheduler() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
