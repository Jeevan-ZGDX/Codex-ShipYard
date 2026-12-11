import asyncio
from datetime import datetime, timezone
from uuid import UUID, uuid4

import httpx
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool
from sqlalchemy.orm import Session

from app.database import Base, get_db
from app.main import app

STORE = "11111111-1111-4111-8111-111111111111"


def test_api_push_pull_and_authentication():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)

    async def override_db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_db] = override_db
    try:
        async def exercise_api():
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                assert (await client.get("/api/v1/sync/pull")).status_code == 401
                login = await client.post("/api/v1/auth/demo-login")
                assert login.status_code == 200
                token = login.json()["access_token"]
                headers = {"Authorization": f"Bearer {token}"}
                customer_id = str(uuid4())
                event_id = str(uuid4())
                payload = {
                    "store": {"id": STORE, "name": "Sri Lakshmi Stores", "preferred_language": "ta"},
                    "customers": [{"id": customer_id, "store_id": STORE, "name": "ரவி", "phone": "9876543210"}],
                    "events": [{"id": event_id, "store_id": STORE, "customer_id": customer_id, "type": "CREDIT", "amount_minor": 12500, "occurred_at": datetime.now(timezone.utc).isoformat(), "device_id": str(uuid4())}],
                }
                first = await client.post("/api/v1/sync/push", json=payload, headers=headers)
                assert first.status_code == 200
                assert [result["status"] for result in first.json()["results"]] == ["accepted", "accepted", "accepted"]
                duplicate = await client.post("/api/v1/sync/push", json=payload, headers=headers)
                assert [result["status"] for result in duplicate.json()["results"]] == ["accepted", "duplicate", "duplicate"]
                summary = await client.get("/api/v1/dashboard/summary", headers=headers)
                assert summary.json()["total_outstanding_minor"] == 12500
                pulled = await client.get("/api/v1/sync/pull?after_seq=0", headers=headers)
                assert pulled.json()["store"]["name"] == "Sri Lakshmi Stores"
                assert len(pulled.json()["events"]) == 1
                assert len(pulled.json()["customers"]) == 1
                assert pulled.json()["customers"][0]["id"] == customer_id

        asyncio.run(exercise_api())
    finally:
        app.dependency_overrides.clear()


def test_firebase_auth_endpoint_issues_store_scoped_token(monkeypatch):
    from app import main as app_main
    from app.auth import Principal

    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)

    async def override_db():
        with Session(engine) as session:
            yield session

    monkeypatch.setattr(
        app_main,
        "firebase_principal",
        lambda token: (Principal("55555555-5555-4555-8555-555555555555", "66666666-6666-4666-8666-666666666666"), "owner@example.com", "Owner's Store"),
    )
    app.dependency_overrides[get_db] = override_db
    try:
        async def exercise_firebase():
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                resp = await client.post("/api/v1/auth/firebase", json={"id_token": "x" * 30})
                assert resp.status_code == 200
                body = resp.json()
                assert body["access_token"].startswith("khata.")
                assert body["store_id"] == "66666666-6666-4666-8666-666666666666"
                pulled = await client.get("/api/v1/sync/pull?after_seq=0", headers={"Authorization": f"Bearer {body['access_token']}"})
                assert pulled.status_code == 200
                assert pulled.json()["store"]["name"] == "Owner's Store"

        asyncio.run(exercise_firebase())
    finally:
        app.dependency_overrides.clear()
