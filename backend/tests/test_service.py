from datetime import datetime, timezone
from uuid import UUID, uuid4
from app.schemas import LedgerEvent, LedgerType
from app.service import LedgerService

STORE = UUID("11111111-1111-4111-8111-111111111111")
def event(event_id=None, store=STORE, amount=1000):
    return LedgerEvent(id=event_id or uuid4(), store_id=store, customer_id=uuid4(), type=LedgerType.CREDIT, amount_minor=amount, occurred_at=datetime.now(timezone.utc), device_id=uuid4())

def test_push_is_idempotent():
    service = LedgerService(STORE); item = event()
    assert service.push([item])[0]["status"] == "accepted"
    assert service.push([item])[0]["status"] == "duplicate"
    assert len(service.events) == 1

def test_conflicting_reuse_is_rejected():
    service = LedgerService(STORE); item = event()
    service.push([item])
    assert service.push([item.model_copy(update={"amount_minor": 2000})])[0]["reason"] == "idempotency_conflict"

def test_store_isolation():
    service = LedgerService(STORE)
    assert service.push([event(store=UUID("33333333-3333-4333-8333-333333333333"))])[0]["status"] == "rejected"

def test_pull_uses_server_cursor():
    service = LedgerService(STORE); first, second = event(), event()
    service.push([first, second]); items, cursor = service.pull(1)
    assert len(items) == 1 and items[0].event.id == second.id and cursor == 2
