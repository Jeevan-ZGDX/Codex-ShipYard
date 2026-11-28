from datetime import datetime
from enum import Enum
from uuid import UUID
from pydantic import BaseModel, Field

class LedgerType(str, Enum):
    CREDIT = "CREDIT"
    PAYMENT = "PAYMENT"

class CustomerCreate(BaseModel):
    id: UUID
    store_id: UUID
    name: str = Field(min_length=1, max_length=120)
    phone: str | None = None

class Customer(CustomerCreate):
    created_at: datetime

class LedgerEvent(BaseModel):
    id: UUID
    store_id: UUID
    customer_id: UUID
    type: LedgerType
    amount_minor: int = Field(gt=0)
    note: str | None = None
    occurred_at: datetime
    device_id: UUID

class PushRequest(BaseModel):
    events: list[LedgerEvent] = Field(max_length=100)

class PushResult(BaseModel):
    id: UUID
    status: str
    reason: str | None = None
    server_seq: int | None = None

class PushResponse(BaseModel):
    results: list[PushResult]

class PullResponse(BaseModel):
    events: list[LedgerEvent]
    next_cursor: int
