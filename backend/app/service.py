from dataclasses import dataclass
from uuid import UUID
from .schemas import LedgerEvent

@dataclass
class StoredEvent:
    event: LedgerEvent
    server_seq: int

class LedgerService:
    """In-memory development service; replace storage with SQLAlchemy repository in deployment."""
    def __init__(self, authorised_store: UUID):
        self.authorised_store = authorised_store
        self.events: dict[UUID, StoredEvent] = {}
        self.sequence = 0

    def push(self, events: list[LedgerEvent]):
        results = []
        for event in events:
            if event.store_id != self.authorised_store:
                results.append({"id": event.id, "status": "rejected", "reason": "store_not_authorised"})
                continue
            previous = self.events.get(event.id)
            if previous:
                if previous.event.model_dump() != event.model_dump():
                    results.append({"id": event.id, "status": "rejected", "reason": "idempotency_conflict"})
                else:
                    results.append({"id": event.id, "status": "duplicate", "server_seq": previous.server_seq})
                continue
            self.sequence += 1
            self.events[event.id] = StoredEvent(event, self.sequence)
            results.append({"id": event.id, "status": "accepted", "server_seq": self.sequence})
        return results

    def pull(self, after_seq: int):
        items = [stored for stored in self.events.values() if stored.server_seq > after_seq]
        items.sort(key=lambda item: item.server_seq)
        return items, self.sequence
