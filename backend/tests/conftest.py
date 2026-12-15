"""Test fixtures: temp SQLite DB, TestClient, mocked httpx transports."""
import os
import tempfile

import pytest

_tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp.name}"
os.environ["SECRET_KEY"] = "test-secret-key"

from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.seed import seed_all  # noqa: E402
from app.database import SessionLocal  # noqa: E402

Base.metadata.create_all(bind=engine)
_db = SessionLocal()
seed_all(_db)
_db.close()


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def auth_headers(client):
    resp = client.post("/api/auth/login",
                       json={"email": "admin@researchhub.local", "password": "admin123"})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def make_mock_client(handler):
    import httpx

    return httpx.Client(transport=httpx.MockTransport(handler))
