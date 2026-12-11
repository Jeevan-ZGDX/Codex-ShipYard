from datetime import datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database import Base
from app.schemas import CustomerCreate, LedgerEvent, LedgerType
from app.service import PersistentService

STORE = UUID("11111111-1111-4111-8111-111111111111")


def make_db() -> Session:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    return Session(engine)


def customer(customer_id=None):
    return CustomerCreate(id=customer_id or uuid4(), store_id=STORE, name="ரவி", phone="9876543210")


def event(customer_id):
    return LedgerEvent(id=uuid4(), store_id=STORE, customer_id=customer_id, type=LedgerType.CREDIT, amount_minor=1000, occurred_at=datetime.now(timezone.utc), device_id=uuid4())


def test_customer_and_ledger_persist_and_are_idempotent():
    db = make_db()
    service = PersistentService(db)
    person = customer()
    assert service.push_customers(str(STORE), [person], [])[0].status == "accepted"
    item = event(person.id)
    assert service.push_events(str(STORE), [item])[0].status == "accepted"
    db.commit()
    assert service.push_events(str(STORE), [item])[0].status == "duplicate"
    assert len(service.customer_ledger(str(STORE), str(person.id))) == 1


def test_conflicting_event_reuse_is_rejected():
    db = make_db()
    service = PersistentService(db)
    person = customer()
    service.push_customers(str(STORE), [person], [])
    item = event(person.id)
    service.push_events(str(STORE), [item])
    conflict = item.model_copy(update={"amount_minor": 2000})
    assert service.push_events(str(STORE), [conflict])[0].reason == "idempotency_conflict"


def test_store_isolation_and_server_cursor():
    db = make_db()
    service = PersistentService(db)
    person = customer()
    service.push_customers(str(STORE), [person], [])
    foreign = event(person.id).model_copy(update={"store_id": UUID("33333333-3333-4333-8333-333333333333")})
    assert service.push_events(str(STORE), [foreign])[0].status == "rejected"
    first = event(person.id)
    second = event(person.id)
    service.push_events(str(STORE), [first, second])
    db.commit()
    store, events, customers, cursor = service.pull(str(STORE), 1)
    assert store is None
    assert len(events) == 1 and events[0].id == second.id and cursor == 2
    assert len(customers) == 1 and customers[0].id == person.id


def test_archive_is_store_scoped_and_reversible_history_remains():
    db = make_db()
    service = PersistentService(db)
    person = customer()
    service.push_customers(str(STORE), [person], [])
    item = event(person.id)
    service.push_events(str(STORE), [item])
    assert service.archive_customer(str(STORE), str(person.id)) is not None
    assert service.list_customers(str(STORE)) == []
    assert len(service.customer_ledger(str(STORE), str(person.id))) == 1


def test_conflicting_customer_reuse_is_rejected():
    db = make_db()
    service = PersistentService(db)
    person = customer()
    assert service.push_customers(str(STORE), [person], [])[0].status == "accepted"
    conflict = person.model_copy(update={"name": "வேறு பெயர்"})
    result = service.push_customers(str(STORE), [conflict], [])[0]
    assert result.status == "rejected" and result.reason == "idempotency_conflict"
