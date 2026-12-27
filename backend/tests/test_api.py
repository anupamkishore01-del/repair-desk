import os
import tempfile
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import app
from app.models import RepairNote, Ticket, TicketHistory
from app.seed import seed_database


@pytest.fixture()
def client():
    fd, db_path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    test_url = f"sqlite:///{db_path}"
    engine = create_engine(test_url, connect_args={"check_same_thread": False}, future=True)
    TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, future=True)
    Base.metadata.create_all(bind=engine)

    with TestingSessionLocal() as db:
        seed_database(db)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        test_client.session_factory = TestingSessionLocal  # type: ignore[attr-defined]
        yield test_client

    app.dependency_overrides.clear()
    engine.dispose()
    if os.path.exists(db_path):
        os.remove(db_path)


def test_seed_contains_25_tickets_and_required_examples(client: TestClient):
    res = client.get("/api/tickets", params={"page": 1, "page_size": 50})
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 25
    devices = " | ".join(item["device"] + " " + item["issue"] for item in data["items"]).lower()
    assert "projector" in devices and "intermittent" in devices
    assert "borrowed" in devices and "adapter" in devices
    assert "tablet" in devices or "tab s9" in devices


def test_query_pagination_and_filters(client: TestClient):
    page1 = client.get("/api/tickets", params={"page": 1, "page_size": 10}).json()
    page2 = client.get("/api/tickets", params={"page": 2, "page_size": 10}).json()
    page3 = client.get("/api/tickets", params={"page": 3, "page_size": 10}).json()

    assert len(page1["items"]) == 10
    assert len(page2["items"]) == 10
    assert len(page3["items"]) == 5
    assert page1["total_pages"] == 3

    ids_1 = {t["id"] for t in page1["items"]}
    ids_2 = {t["id"] for t in page2["items"]}
    assert ids_1.isdisjoint(ids_2)

    filtered = client.get("/api/tickets", params={"status": "awaiting_parts"}).json()
    assert filtered["total"] >= 3
    assert all(t["status"] == "awaiting_parts" for t in filtered["items"])

    search = client.get("/api/tickets", params={"q": "Projector"}).json()
    assert search["total"] == 1
    assert "Projector" in search["items"][0]["device"]


def test_invalid_transition_and_handover_note_requirement(client: TestClient):
    # Create an unassigned ticket (status = logged)
    created = client.post(
        "/api/tickets",
        json={
            "device": "Oscilloscope Probe Set",
            "issue": "Broken ground clip",
            "owner_alias": "ece-lab",
            "priority": "normal",
            "actor": "Alex Rivera",
        },
    )
    assert created.status_code == 201
    ticket = created.json()
    assert ticket["status"] == "logged"
    assert ticket["version"] == 1

    # Cannot jump directly from logged -> ready
    bad = client.patch(
        f"/api/tickets/{ticket['id']}",
        json={"version": 1, "actor": "Alex Rivera", "status": "ready"},
    )
    assert bad.status_code == 422
    assert bad.json()["detail"]["code"] == "invalid_transition"

    # Cannot assign without technician
    no_tech = client.patch(
        f"/api/tickets/{ticket['id']}",
        json={"version": 1, "actor": "Alex Rivera", "status": "assigned"},
    )
    assert no_tech.status_code == 422
    assert no_tech.json()["detail"]["code"] == "technician_required"

    # Move logged -> diagnosing -> ready -> handed_back
    step1 = client.patch(
        f"/api/tickets/{ticket['id']}",
        json={
            "version": 1,
            "actor": "Alex Rivera",
            "technician": "Alex Rivera",
            "status": "diagnosing",
            "diagnosis": "Ground lead sheared inside boot.",
        },
    )
    assert step1.status_code == 200
    assert step1.json()["version"] == 2

    step2 = client.patch(
        f"/api/tickets/{ticket['id']}",
        json={"version": 2, "actor": "Alex Rivera", "status": "ready"},
    )
    assert step2.status_code == 200
    assert step2.json()["version"] == 3

    # Missing handover_note fails
    missing_handover = client.patch(
        f"/api/tickets/{ticket['id']}",
        json={
            "version": 3,
            "actor": "Alex Rivera",
            "status": "handed_back",
            "handover_note": "   ",
        },
    )
    assert missing_handover.status_code == 422
    assert missing_handover.json()["detail"]["code"] == "handover_note_required"

    # Valid handover
    handed_back = client.patch(
        f"/api/tickets/{ticket['id']}",
        json={
            "version": 3,
            "actor": "Alex Rivera",
            "status": "handed_back",
            "handover_note": "Replaced ground clip and tested 10x attenuation.",
        },
    )
    assert handed_back.status_code == 200
    assert handed_back.json()["status"] == "handed_back"
    assert handed_back.json()["version"] == 4

    # Reopen repair: handed_back -> diagnosing
    reopened = client.patch(
        f"/api/tickets/{ticket['id']}",
        json={
            "version": 4,
            "actor": "Priya Nair",
            "status": "diagnosing",
            "new_note": "Owner reported intermittent BNC collar rattle.",
            "new_note_type": "diagnosis",
        },
    )
    assert reopened.status_code == 200
    body = reopened.json()
    assert body["status"] == "diagnosing"
    assert body["version"] == 5
    assert len(body["repair_notes"]) >= 1
    assert any(h["new_value"] == "handed_back" for h in body["history_entries"])


def test_concurrent_update_returns_409_with_server_state(client: TestClient):
    ticket = client.get("/api/tickets", params={"q": "Projector"}).json()["items"][0]
    ticket_id = ticket["id"]
    initial_version = ticket["version"]

    # Operator A saves first
    save_a = client.patch(
        f"/api/tickets/{ticket_id}",
        json={
            "version": initial_version,
            "actor": "Alex Rivera",
            "diagnosis": "Fan bearing seized at 50C; replacement 40mm 12V fan needed.",
            "status": "awaiting_parts",
        },
    )
    assert save_a.status_code == 200
    assert save_a.json()["version"] == initial_version + 1

    # Operator B saves with stale version
    save_b = client.patch(
        f"/api/tickets/{ticket_id}",
        json={
            "version": initial_version,
            "actor": "Priya Nair",
            "diagnosis": "Cleaned dust filter only; monitoring.",
            "status": "ready",
        },
    )
    assert save_b.status_code == 409
    detail = save_b.json()["detail"]
    assert detail["code"] == "version_conflict"
    assert detail["server_ticket"]["version"] == initial_version + 1
    assert detail["server_ticket"]["updated_by"] == "Alex Rivera"
    assert detail["server_ticket"]["status"] == "awaiting_parts"


def test_rollback_of_ticket_and_history_on_failed_save(client: TestClient):
    ticket = client.get("/api/tickets", params={"q": "Projector"}).json()["items"][0]
    ticket_id = ticket["id"]
    before_detail = client.get(f"/api/tickets/{ticket_id}").json()
    before_version = before_detail["version"]
    before_history_count = len(before_detail["history_entries"])
    before_notes_count = len(before_detail["repair_notes"])

    # Simulate a database commit failure after the UPDATE and TicketHistory/RepairNote inserts.
    SessionLocal = client.session_factory  # type: ignore[attr-defined]
    with patch(
        "sqlalchemy.orm.session.Session.commit", side_effect=RuntimeError("simulated disk error")
    ):
        with pytest.raises(RuntimeError, match="simulated disk error"):
            client.patch(
                f"/api/tickets/{ticket_id}",
                json={
                    "version": before_version,
                    "actor": "Sam Chen",
                    "diagnosis": "Should never persist",
                    "new_note": "Orphan note that must roll back",
                    "new_note_type": "diagnosis",
                },
            )

    # Verify both ticket version/diagnosis and history/notes rolled back cleanly.
    with SessionLocal() as db:
        db_ticket = db.scalar(select(Ticket).where(Ticket.id == ticket_id))
        assert db_ticket is not None
        assert db_ticket.version == before_version
        assert db_ticket.diagnosis == before_detail["diagnosis"]
        history_rows = list(
            db.scalars(select(TicketHistory).where(TicketHistory.ticket_id == ticket_id))
        )
        note_rows = list(db.scalars(select(RepairNote).where(RepairNote.ticket_id == ticket_id)))
        assert len(history_rows) == before_history_count
        assert len(note_rows) == before_notes_count
