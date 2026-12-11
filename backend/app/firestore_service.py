import hashlib
import json
from datetime import datetime, timezone

from google.cloud import firestore

from .firebase_client import get_firestore_client
from .schemas import (
    BillCreate,
    Customer,
    CustomerCreate,
    DashboardSummary,
    LedgerEvent,
    ProductCreate,
    PushResult,
    StockMovementCreate,
    StoreProfileUpsert,
)


def _hash(value: object) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, default=str).encode()).hexdigest()


def _parse_dt(value: object) -> datetime:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str):
        dt = datetime.fromisoformat(value)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc)


class FirestoreService:
    def __init__(self, client=None):
        self.db = client or get_firestore_client()

    def _store_ref(self, store_id: str):
        return self.db.collection("stores").document(store_id)

    def _next_sequence(self, store_id: str) -> int:
        cursor_ref = self._store_ref(store_id).collection("meta").document("sync_cursor")
        transaction = self.db.transaction()

        @firestore.transactional
        def _increment(txn):
            snap = cursor_ref.get(transaction=txn)
            current = snap.to_dict().get("next_seq", 1) if snap.exists else 1
            txn.set(cursor_ref, {"next_seq": current + 1}, merge=True)
            return current

        return _increment(transaction)

    def ensure_store(self, store_id: str, owner_user_id: str, default_name: str) -> None:
        ref = self._store_ref(store_id)
        if not ref.get().exists:
            ref.set(
                {
                    "id": store_id,
                    "owner_user_id": owner_user_id,
                    "name": default_name,
                    "preferred_language": "ta",
                    "created_at": datetime.now(timezone.utc).isoformat(),
                }
            )

    def upsert_store(self, store_id: str, owner_user_id: str, payload: StoreProfileUpsert) -> PushResult:
        if str(payload.id) != store_id:
            return PushResult(id=payload.id, status="rejected", reason="store_not_authorised")
        ref = self._store_ref(store_id)
        existing = ref.get()
        data = {
            "id": store_id,
            "owner_user_id": owner_user_id,
            "name": payload.name,
            "preferred_language": payload.preferred_language,
        }
        if not existing.exists:
            data["created_at"] = datetime.now(timezone.utc).isoformat()
        ref.set(data, merge=True)
        return PushResult(id=payload.id, status="accepted")

    def push_customers(self, store_id: str, customers: list[CustomerCreate], archives: list[str]) -> list[PushResult]:
        results: list[PushResult] = []
        col = self._store_ref(store_id).collection("customers")
        for payload in customers:
            if str(payload.store_id) != store_id:
                results.append(PushResult(id=payload.id, status="rejected", reason="store_not_authorised"))
                continue
            ref = col.document(str(payload.id))
            snap = ref.get()
            if snap.exists:
                existing = snap.to_dict()
                if _hash({"store_id": existing.get("store_id"), "name": existing.get("name"), "phone": existing.get("phone")}) != _hash(
                    {"store_id": store_id, "name": payload.name, "phone": payload.phone}
                ):
                    results.append(PushResult(id=payload.id, status="rejected", reason="idempotency_conflict"))
                else:
                    results.append(PushResult(id=payload.id, status="duplicate"))
                continue
            ref.set(
                {
                    "id": str(payload.id),
                    "store_id": store_id,
                    "name": payload.name,
                    "phone": payload.phone,
                    "archived_at": None,
                    "created_at": datetime.now(timezone.utc).isoformat(),
                }
            )
            results.append(PushResult(id=payload.id, status="accepted"))

        for customer_id in archives:
            ref = col.document(customer_id)
            snap = ref.get()
            if not snap.exists or snap.to_dict().get("store_id") != store_id:
                results.append(PushResult(id=customer_id, status="rejected", reason="customer_not_found"))
            else:
                ref.update({"archived_at": datetime.now(timezone.utc).isoformat()})
                results.append(PushResult(id=customer_id, status="accepted"))
        return results

    def push_events(self, store_id: str, events: list[LedgerEvent]) -> list[PushResult]:
        results: list[PushResult] = []
        customers_col = self._store_ref(store_id).collection("customers")
        events_col = self._store_ref(store_id).collection("ledger_events")

        for payload in events:
            if str(payload.store_id) != store_id:
                results.append(PushResult(id=payload.id, status="rejected", reason="store_not_authorised"))
                continue
            cust_snap = customers_col.document(str(payload.customer_id)).get()
            if not cust_snap.exists or cust_snap.to_dict().get("store_id") != store_id:
                results.append(PushResult(id=payload.id, status="rejected", reason="customer_not_found"))
                continue

            ref = events_col.document(str(payload.id))
            snap = ref.get()
            if snap.exists:
                existing = snap.to_dict()
                same = (
                    existing.get("id"),
                    existing.get("store_id"),
                    existing.get("customer_id"),
                    existing.get("type"),
                    existing.get("amount_minor"),
                    existing.get("note"),
                    _parse_dt(existing.get("occurred_at")),
                    existing.get("device_id"),
                ) == (
                    str(payload.id),
                    str(payload.store_id),
                    str(payload.customer_id),
                    payload.type.value,
                    payload.amount_minor,
                    payload.note,
                    payload.occurred_at.astimezone(timezone.utc),
                    str(payload.device_id),
                )
                if not same:
                    results.append(PushResult(id=payload.id, status="rejected", reason="idempotency_conflict"))
                else:
                    results.append(PushResult(id=payload.id, status="duplicate", server_seq=existing.get("server_seq")))
                continue

            seq = self._next_sequence(store_id)
            ref.set(
                {
                    "id": str(payload.id),
                    "store_id": store_id,
                    "customer_id": str(payload.customer_id),
                    "type": payload.type.value,
                    "amount_minor": payload.amount_minor,
                    "note": payload.note,
                    "occurred_at": payload.occurred_at.astimezone(timezone.utc).isoformat(),
                    "device_id": str(payload.device_id),
                    "received_at": datetime.now(timezone.utc).isoformat(),
                    "server_seq": seq,
                }
            )
            results.append(PushResult(id=payload.id, status="accepted", server_seq=seq))
        return results

    def push_inventory(
        self,
        store_id: str,
        products: list[ProductCreate],
        movements: list[StockMovementCreate],
        bills: list[BillCreate],
    ) -> list[PushResult]:
        results: list[PushResult] = []
        store_ref = self._store_ref(store_id)
        for payload in products:
            if str(payload.store_id) != store_id:
                results.append(PushResult(id=payload.id, status="rejected", reason="store_not_authorised"))
                continue
            ref = store_ref.collection("products").document(str(payload.id))
            if ref.get().exists:
                results.append(PushResult(id=payload.id, status="duplicate"))
                continue
            ref.set(
                {
                    "id": str(payload.id),
                    "store_id": store_id,
                    "name": payload.name,
                    "tamil_name": payload.tamil_name,
                    "category": payload.category,
                    "unit": payload.unit,
                    "selling_price_minor": payload.selling_price_minor,
                    "cost_price_minor": payload.cost_price_minor,
                    "stock_threshold": payload.stock_threshold,
                    "created_at": datetime.now(timezone.utc).isoformat(),
                }
            )
            results.append(PushResult(id=payload.id, status="accepted"))

        for payload in movements:
            if str(payload.store_id) != store_id or not store_ref.collection("products").document(str(payload.product_id)).get().exists:
                results.append(PushResult(id=payload.id, status="rejected", reason="product_not_found"))
                continue
            ref = store_ref.collection("stock_movements").document(str(payload.id))
            if ref.get().exists:
                results.append(PushResult(id=payload.id, status="duplicate"))
                continue
            ref.set(
                {
                    "id": str(payload.id),
                    "store_id": store_id,
                    "product_id": str(payload.product_id),
                    "type": payload.type,
                    "quantity": payload.quantity,
                    "unit": payload.unit,
                    "note": payload.note,
                    "occurred_at": payload.occurred_at.astimezone(timezone.utc).isoformat(),
                    "device_id": str(payload.device_id),
                }
            )
            results.append(PushResult(id=payload.id, status="accepted"))

        for payload in bills:
            if str(payload.store_id) != store_id:
                results.append(PushResult(id=payload.id, status="rejected", reason="store_not_authorised"))
                continue
            ref = store_ref.collection("bills").document(str(payload.id))
            if ref.get().exists:
                results.append(PushResult(id=payload.id, status="duplicate"))
                continue
            ref.set(
                {
                    "id": str(payload.id),
                    "store_id": store_id,
                    "customer_id": str(payload.customer_id) if payload.customer_id else None,
                    "lines": payload.lines,
                    "total_minor": payload.total_minor,
                    "created_at": payload.created_at.astimezone(timezone.utc).isoformat(),
                    "device_id": str(payload.device_id),
                }
            )
            results.append(PushResult(id=payload.id, status="accepted"))
        return results

    def pull(self, store_id: str, after_seq: int) -> tuple[StoreProfileUpsert | None, list[LedgerEvent], list[Customer], int]:
        store_ref = self._store_ref(store_id)
        store_snap = store_ref.get()
        store = None
        if store_snap.exists:
            data = store_snap.to_dict()
            store = StoreProfileUpsert.model_validate(
                {"id": data["id"], "name": data["name"], "preferred_language": data.get("preferred_language", "ta")}
            )

        event_docs = store_ref.collection("ledger_events").where("server_seq", ">", after_seq).order_by("server_seq").stream()
        events = [LedgerEvent.model_validate(doc.to_dict()) for doc in event_docs]

        customer_docs = store_ref.collection("customers").stream()
        customers = [Customer.model_validate(doc.to_dict()) for doc in customer_docs]
        customers.sort(key=lambda c: c.created_at, reverse=True)

        max_seq = after_seq
        for doc in store_ref.collection("ledger_events").order_by("server_seq", direction=firestore.Query.DESCENDING).limit(1).stream():
            max_seq = max(max_seq, int(doc.to_dict().get("server_seq", after_seq)))
        return store, events, customers, max_seq

    def list_customers(self, store_id: str, query: str | None = None) -> list[Customer]:
        docs = self._store_ref(store_id).collection("customers").stream()
        rows = [Customer.model_validate(doc.to_dict()) for doc in docs]
        rows = [row for row in rows if row.archived_at is None]
        rows.sort(key=lambda r: r.created_at, reverse=True)
        if query:
            needle = query.casefold()
            rows = [row for row in rows if needle in row.name.casefold() or needle in (row.phone or "").casefold()]
        return rows

    def get_customer(self, store_id: str, customer_id: str) -> Customer | None:
        snap = self._store_ref(store_id).collection("customers").document(customer_id).get()
        if not snap.exists:
            return None
        data = snap.to_dict()
        return Customer.model_validate(data) if data.get("store_id") == store_id else None

    def archive_customer(self, store_id: str, customer_id: str) -> Customer | None:
        ref = self._store_ref(store_id).collection("customers").document(customer_id)
        snap = ref.get()
        if not snap.exists or snap.to_dict().get("store_id") != store_id:
            return None
        archived_at = datetime.now(timezone.utc).isoformat()
        ref.update({"archived_at": archived_at})
        data = snap.to_dict()
        data["archived_at"] = archived_at
        return Customer.model_validate(data)

    def customer_ledger(self, store_id: str, customer_id: str) -> list[LedgerEvent]:
        docs = self._store_ref(store_id).collection("ledger_events").where("customer_id", "==", customer_id).stream()
        events = [LedgerEvent.model_validate(doc.to_dict()) for doc in docs]
        events.sort(key=lambda e: e.occurred_at, reverse=True)
        return events

    def summary(self, store_id: str) -> DashboardSummary:
        store_ref = self._store_ref(store_id)
        events = [LedgerEvent.model_validate(doc.to_dict()) for doc in store_ref.collection("ledger_events").stream()]
        customers = [doc.to_dict() for doc in store_ref.collection("customers").stream() if doc.to_dict().get("archived_at") is None]
        outstanding = sum(row.amount_minor if row.type.value == "CREDIT" else -row.amount_minor for row in events)
        today = datetime.now(timezone.utc).date()
        collected = sum(row.amount_minor for row in events if row.type.value == "PAYMENT" and row.occurred_at.date() == today)
        events.sort(key=lambda item: item.occurred_at, reverse=True)
        return DashboardSummary(
            total_outstanding_minor=max(0, outstanding),
            collected_today_minor=collected,
            customer_count=len(customers),
            recent_transactions=events[:10],
        )
