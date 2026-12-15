"""Configuration. SQLite is the default database (zero setup).

PostgreSQL switch (production): set DATABASE_URL to a PostgreSQL URL, e.g.
    postgresql+psycopg2://user:password@host:5432/research_grant
and install psycopg2. pgvector can be enabled on the same database for
vector search; the app does not require it — matching falls back to TF-IDF.
No code changes are needed; only the DATABASE_URL value changes.
"""
import os

from dotenv import load_dotenv

load_dotenv()

SECRET_KEY = os.getenv("SECRET_KEY", "change-me-in-production")
ADMIN_EMAIL = "admin@researchhub.local"
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "admin123")
DATABASE_URL = os.getenv("DATABASE_URL", "")
OLLAMA_HOST = os.getenv("OLLAMA_HOST", "").strip() or None

SMTP_HOST = os.getenv("SMTP_HOST", "").strip() or None
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "").strip() or None
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "").strip() or None
SMTP_FROM = os.getenv("SMTP_FROM", "").strip() or None

# Date the external sources were last verified live (see api-verification.md).
VERIFIED_ON = "2026-11-28"

# Contact address sent as OpenAlex's `mailto` parameter so requests land in
# the polite pool. No API key is needed; override with OPENALEX_MAILTO.
OPENALEX_MAILTO = os.getenv("OPENALEX_MAILTO", "researchhub@example.org")


def database_url() -> str:
    if DATABASE_URL:
        return DATABASE_URL
    here = os.path.dirname(os.path.abspath(__file__))
    return "sqlite:///" + os.path.join(here, "research_grant.db")
