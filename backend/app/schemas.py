from datetime import datetime
from enum import Enum
from typing import Literal
from uuid import UUID

from pydantic import AliasChoices, BaseModel, ConfigDict, Field


class LedgerType(str, Enum):
    CREDIT = "CREDIT"
    PAYMENT = "PAYMENT"


class CustomerCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    id: UUID
    store_id: UUID = Field(validation_alias=AliasChoices("store_id", "storeId"))
    name: str = Field(min_length=1, max_length=120)
    phone: str | None = Field(default=None, max_length=30)


class GoogleLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    credential: str = Field(min_length=20)


class FirebaseLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    id_token: str = Field(min_length=20, validation_alias=AliasChoices("id_token", "idToken"))


class Customer(CustomerCreate):
    created_at: datetime
    archived_at: datetime | None = None
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class LedgerEvent(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    id: UUID
    store_id: UUID = Field(validation_alias=AliasChoices("store_id", "storeId"))
    customer_id: UUID = Field(validation_alias=AliasChoices("customer_id", "customerId"))
    type: LedgerType
    amount_minor: int = Field(gt=0, validation_alias=AliasChoices("amount_minor", "amountMinor"))
    note: str | None = Field(default=None, max_length=240)
    occurred_at: datetime = Field(validation_alias=AliasChoices("occurred_at", "occurredAt"))
    device_id: UUID = Field(validation_alias=AliasChoices("device_id", "deviceId"))


class CustomerArchive(BaseModel):
    id: UUID


class ProductCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    id: UUID
    store_id: UUID = Field(validation_alias=AliasChoices("store_id", "storeId"))
    name: str = Field(min_length=1, max_length=120)
    tamil_name: str | None = Field(default=None, max_length=120, validation_alias=AliasChoices("tamil_name", "tamilName"))
    category: str = Field(min_length=1, max_length=80)
    unit: str = Field(min_length=1, max_length=16)
    selling_price_minor: int = Field(ge=0, validation_alias=AliasChoices("selling_price_minor", "sellingPriceMinor"))
    cost_price_minor: int = Field(ge=0, validation_alias=AliasChoices("cost_price_minor", "costPriceMinor"))
    stock_threshold: int = Field(ge=0, validation_alias=AliasChoices("stock_threshold", "stockThreshold"))


class StockMovementCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    id: UUID
    store_id: UUID = Field(validation_alias=AliasChoices("store_id", "storeId"))
    product_id: UUID = Field(validation_alias=AliasChoices("product_id", "productId"))
    type: str
    quantity: int = Field(gt=0)
    unit: str
    note: str | None = Field(default=None, max_length=240)
    occurred_at: datetime = Field(validation_alias=AliasChoices("occurred_at", "occurredAt"))
    device_id: UUID = Field(validation_alias=AliasChoices("device_id", "deviceId"))


class BillCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    id: UUID
    store_id: UUID = Field(validation_alias=AliasChoices("store_id", "storeId"))
    customer_id: UUID | None = Field(default=None, validation_alias=AliasChoices("customer_id", "customerId"))
    lines: list[dict] = Field(min_length=1, max_length=100)
    total_minor: int = Field(gt=0, validation_alias=AliasChoices("total_minor", "totalMinor"))
    created_at: datetime = Field(validation_alias=AliasChoices("created_at", "createdAt"))
    device_id: UUID = Field(validation_alias=AliasChoices("device_id", "deviceId"))


class StoreProfileUpsert(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    id: UUID
    name: str = Field(min_length=1, max_length=160)
    preferred_language: Literal["ta", "en"] = Field(default="ta", validation_alias=AliasChoices("preferred_language", "preferredLanguage"))


class PushRequest(BaseModel):
    store: StoreProfileUpsert | None = None
    events: list[LedgerEvent] = Field(default_factory=list, max_length=100)
    customers: list[CustomerCreate] = Field(default_factory=list, max_length=100)
    customer_archives: list[CustomerArchive] = Field(default_factory=list, max_length=100)
    products: list[ProductCreate] = Field(default_factory=list, max_length=100)
    stock_movements: list[StockMovementCreate] = Field(default_factory=list, max_length=200)
    bills: list[BillCreate] = Field(default_factory=list, max_length=100)


class PushResult(BaseModel):
    id: UUID
    status: str
    reason: str | None = None
    server_seq: int | None = None


class PushResponse(BaseModel):
    results: list[PushResult]


class PullResponse(BaseModel):
    store: StoreProfileUpsert | None = None
    events: list[LedgerEvent]
    customers: list[Customer] = Field(default_factory=list)
    next_cursor: int


class DashboardSummary(BaseModel):
    total_outstanding_minor: int
    collected_today_minor: int
    customer_count: int
    recent_transactions: list[LedgerEvent]
