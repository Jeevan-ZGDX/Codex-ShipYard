import hashlib
import json
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import models
from .schemas import BillCreate, Customer, CustomerCreate, DashboardSummary, LedgerEvent, ProductCreate, PushResult, StockMovementCreate, StoreProfileUpsert


def _hash(value: object) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, default=str).encode()).hexdigest()


def customer_read(row: models.Customer) -> Customer:
    return Customer.model_validate({"id": row.id, "store_id": row.store_id, "name": row.name, "phone": row.phone, "created_at": row.created_at, "archived_at": row.archived_at})


def event_read(row: models.LedgerEvent) -> LedgerEvent:
    return LedgerEvent.model_validate({"id": row.id, "store_id": row.store_id, "customer_id": row.customer_id, "type": row.type, "amount_minor": row.amount_minor, "note": row.note, "occurred_at": row.occurred_at, "device_id": row.device_id})


def _same_event(row: models.LedgerEvent, payload: LedgerEvent) -> bool:
    stored_time = row.occurred_at.replace(tzinfo=timezone.utc) if row.occurred_at.tzinfo is None else row.occurred_at.astimezone(timezone.utc)
    incoming_time = payload.occurred_at.astimezone(timezone.utc)
    return (row.id, row.store_id, row.customer_id, row.type, row.amount_minor, row.note, stored_time, row.device_id) == (str(payload.id), str(payload.store_id), str(payload.customer_id), payload.type.value, payload.amount_minor, payload.note, incoming_time, str(payload.device_id))


class PersistentService:
    def __init__(self, db: Session):
        self.db = db

    def _next_sequence(self) -> int:
        cursor = self.db.scalars(select(models.SyncCursor).where(models.SyncCursor.id == 1).with_for_update()).first()
        if cursor is None:
            cursor = models.SyncCursor(id=1, next_seq=1)
            self.db.add(cursor)
            self.db.flush()
        value = cursor.next_seq
        cursor.next_seq += 1
        return value

    def upsert_store(self, store_id: str, owner_user_id: str, payload: StoreProfileUpsert) -> PushResult:
        if str(payload.id) != store_id:
            return PushResult(id=payload.id, status="rejected", reason="store_not_authorised")
        existing = self.db.get(models.Store, store_id)
        if existing is None:
            self.db.add(models.Store(id=store_id, owner_user_id=owner_user_id, name=payload.name, preferred_language=payload.preferred_language))
        else:
            existing.name = payload.name
            existing.preferred_language = payload.preferred_language
        return PushResult(id=payload.id, status="accepted")

    def push_customers(self, store_id: str, customers: list[CustomerCreate], archives: list[str]) -> list[PushResult]:
        results: list[PushResult] = []
        for payload in customers:
            existing = self.db.get(models.Customer, str(payload.id))
            if existing:
                if _hash({"store_id": existing.store_id, "name": existing.name, "phone": existing.phone}) != _hash({"store_id": store_id, "name": payload.name, "phone": payload.phone}):
                    results.append(PushResult(id=payload.id, status="rejected", reason="idempotency_conflict"))
                else:
                    results.append(PushResult(id=payload.id, status="duplicate"))
                continue
            if str(payload.store_id) != store_id:
                results.append(PushResult(id=payload.id, status="rejected", reason="store_not_authorised"))
                continue
            self.db.add(models.Customer(id=str(payload.id), store_id=store_id, name=payload.name, phone=payload.phone))
            results.append(PushResult(id=payload.id, status="accepted"))
        for customer_id in archives:
            row = self.db.get(models.Customer, customer_id)
            if row is None or row.store_id != store_id:
                results.append(PushResult(id=customer_id, status="rejected", reason="customer_not_found"))
            else:
                row.archived_at = datetime.now(timezone.utc)
                results.append(PushResult(id=customer_id, status="accepted"))
        return results

    def push_events(self, store_id: str, events: list[LedgerEvent]) -> list[PushResult]:
        results: list[PushResult] = []
        for payload in events:
            if str(payload.store_id) != store_id:
                results.append(PushResult(id=payload.id, status="rejected", reason="store_not_authorised"))
                continue
            customer = self.db.get(models.Customer, str(payload.customer_id))
            if customer is None or customer.store_id != store_id:
                results.append(PushResult(id=payload.id, status="rejected", reason="customer_not_found"))
                continue
            existing = self.db.get(models.LedgerEvent, str(payload.id))
            if existing:
                if not _same_event(existing, payload):
                    results.append(PushResult(id=payload.id, status="rejected", reason="idempotency_conflict"))
                else:
                    results.append(PushResult(id=payload.id, status="duplicate", server_seq=existing.server_seq))
                continue
            row = models.LedgerEvent(id=str(payload.id), store_id=store_id, customer_id=str(payload.customer_id), type=payload.type.value, amount_minor=payload.amount_minor, note=payload.note, occurred_at=payload.occurred_at, device_id=str(payload.device_id), server_seq=self._next_sequence())
            self.db.add(row)
            results.append(PushResult(id=payload.id, status="accepted", server_seq=row.server_seq))
        return results

    def push_inventory(self, store_id: str, products: list[ProductCreate], movements: list[StockMovementCreate], bills: list[BillCreate]) -> list[PushResult]:
        results: list[PushResult] = []
        for payload in products:
            if str(payload.store_id) != store_id:
                results.append(PushResult(id=payload.id, status="rejected", reason="store_not_authorised")); continue
            existing = self.db.get(models.Product, str(payload.id))
            if existing:
                results.append(PushResult(id=payload.id, status="duplicate")); continue
            self.db.add(models.Product(id=str(payload.id), store_id=store_id, name=payload.name, tamil_name=payload.tamil_name, category=payload.category, unit=payload.unit, selling_price_minor=payload.selling_price_minor, cost_price_minor=payload.cost_price_minor, stock_threshold=payload.stock_threshold))
            results.append(PushResult(id=payload.id, status="accepted"))
        for payload in movements:
            if str(payload.store_id) != store_id or self.db.get(models.Product, str(payload.product_id)) is None:
                results.append(PushResult(id=payload.id, status="rejected", reason="product_not_found")); continue
            if self.db.get(models.StockMovement, str(payload.id)):
                results.append(PushResult(id=payload.id, status="duplicate")); continue
            self.db.add(models.StockMovement(id=str(payload.id), store_id=store_id, product_id=str(payload.product_id), type=payload.type, quantity=payload.quantity, unit=payload.unit, note=payload.note, occurred_at=payload.occurred_at, device_id=str(payload.device_id)))
            results.append(PushResult(id=payload.id, status="accepted"))
        for payload in bills:
            if str(payload.store_id) != store_id:
                results.append(PushResult(id=payload.id, status="rejected", reason="store_not_authorised")); continue
            if self.db.get(models.Bill, str(payload.id)):
                results.append(PushResult(id=payload.id, status="duplicate")); continue
            self.db.add(models.Bill(id=str(payload.id), store_id=store_id, customer_id=str(payload.customer_id) if payload.customer_id else None, lines=payload.lines, total_minor=payload.total_minor, created_at=payload.created_at, device_id=str(payload.device_id)))
            results.append(PushResult(id=payload.id, status="accepted"))
        return results

    def pull(self, store_id: str, after_seq: int) -> tuple[StoreProfileUpsert | None, list[LedgerEvent], list[Customer], int]:
        store_row = self.db.get(models.Store, store_id)
        store = StoreProfileUpsert.model_validate({"id": store_row.id, "name": store_row.name, "preferred_language": store_row.preferred_language}) if store_row else None
        rows = self.db.scalars(select(models.LedgerEvent).where(models.LedgerEvent.store_id == store_id, models.LedgerEvent.server_seq > after_seq).order_by(models.LedgerEvent.server_seq)).all()
        customer_rows = self.db.scalars(select(models.Customer).where(models.Customer.store_id == store_id).order_by(models.Customer.created_at.desc())).all()
        cursor = self.db.scalar(select(func.max(models.LedgerEvent.server_seq)).where(models.LedgerEvent.store_id == store_id)) or after_seq
        return store, [event_read(row) for row in rows], [customer_read(row) for row in customer_rows], cursor

    def list_customers(self, store_id: str, query: str | None = None) -> list[Customer]:
        rows = self.db.scalars(select(models.Customer).where(models.Customer.store_id == store_id, models.Customer.archived_at.is_(None)).order_by(models.Customer.created_at.desc())).all()
        if query:
            needle = query.casefold()
            rows = [row for row in rows if needle in row.name.casefold() or needle in (row.phone or "").casefold()]
        return [customer_read(row) for row in rows]

    def get_customer(self, store_id: str, customer_id: str) -> Customer | None:
        row = self.db.get(models.Customer, customer_id)
        return customer_read(row) if row and row.store_id == store_id else None

    def archive_customer(self, store_id: str, customer_id: str) -> Customer | None:
        row = self.db.get(models.Customer, customer_id)
        if row is None or row.store_id != store_id:
            return None
        row.archived_at = datetime.now(timezone.utc)
        return customer_read(row)

    def customer_ledger(self, store_id: str, customer_id: str) -> list[LedgerEvent]:
        rows = self.db.scalars(select(models.LedgerEvent).where(models.LedgerEvent.store_id == store_id, models.LedgerEvent.customer_id == customer_id).order_by(models.LedgerEvent.occurred_at.desc())).all()
        return [event_read(row) for row in rows]

    def summary(self, store_id: str) -> DashboardSummary:
        events = self.db.scalars(select(models.LedgerEvent).where(models.LedgerEvent.store_id == store_id)).all()
        customers = self.db.scalar(select(func.count()).select_from(models.Customer).where(models.Customer.store_id == store_id, models.Customer.archived_at.is_(None))) or 0
        outstanding = sum(row.amount_minor if row.type == "CREDIT" else -row.amount_minor for row in events)
        today = datetime.now(timezone.utc).date()
        collected = sum(row.amount_minor for row in events if row.type == "PAYMENT" and row.occurred_at.date() == today)
        return DashboardSummary(total_outstanding_minor=max(0, outstanding), collected_today_minor=collected, customer_count=customers, recent_transactions=[event_read(row) for row in sorted(events, key=lambda item: item.occurred_at, reverse=True)[:10]])
