from uuid import UUID

from fastapi import Depends, FastAPI, Header, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from .auth import Principal, create_session_token, current_principal, demo_login, firebase_principal, google_principal
from .config import FRONTEND_ORIGIN, STORAGE_BACKEND, assert_safe_auth_config
from .database import get_db
from .firestore_service import FirestoreService
from .schemas import Customer, DashboardSummary, FirebaseLoginRequest, GoogleLoginRequest, PullResponse, PushRequest, PushResponse
from .service import PersistentService
from . import models

app = FastAPI(title="Tamil Digital Khata API", version="0.2.0")
assert_safe_auth_config()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in FRONTEND_ORIGIN.split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/health")
async def health() -> dict[str, str]:
    from .config import APP_ENV

    return {"status": "ok", "environment": APP_ENV}


@app.post("/api/v1/auth/demo-login")
async def login() -> dict[str, str]:
    return demo_login()


def get_ledger_service(db: Session):
    if STORAGE_BACKEND == "firestore":
        return FirestoreService()
    return PersistentService(db)


@app.post("/api/v1/auth/google")
async def google_login(payload: GoogleLoginRequest, db: Session = Depends(get_db)) -> dict[str, str]:
    principal, email = google_principal(db, payload.credential)
    db.commit()
    return {"access_token": create_session_token(principal.user_id, principal.store_id, email), "token_type": "bearer", "user_id": principal.user_id, "store_id": principal.store_id}


@app.post("/api/v1/auth/firebase")
async def firebase_login(payload: FirebaseLoginRequest, db: Session = Depends(get_db)) -> dict[str, str]:
    principal, email, default_store_name = firebase_principal(payload.id_token)
    if STORAGE_BACKEND == "firestore":
        FirestoreService().ensure_store(principal.store_id, principal.user_id, default_store_name)
    else:
        if db.get(models.Store, principal.store_id) is None:
            db.add(models.Store(id=principal.store_id, owner_user_id=principal.user_id, name=default_store_name, preferred_language="ta"))
            db.commit()
    return {"access_token": create_session_token(principal.user_id, principal.store_id, email), "token_type": "bearer", "user_id": principal.user_id, "store_id": principal.store_id}


def store_id(principal: Principal) -> str:
    return principal.store_id


@app.post("/api/v1/sync/push", response_model=PushResponse)
async def push(payload: PushRequest, principal: Principal = Depends(current_principal), db: Session = Depends(get_db)) -> PushResponse:
    service = get_ledger_service(db)
    results = []
    if payload.store is not None:
        results.append(service.upsert_store(store_id(principal), principal.user_id, payload.store))
    results.extend(service.push_customers(store_id(principal), payload.customers, [str(item.id) for item in payload.customer_archives]))
    results.extend(service.push_events(store_id(principal), payload.events))
    results.extend(service.push_inventory(store_id(principal), payload.products, payload.stock_movements, payload.bills))
    if STORAGE_BACKEND != "firestore":
        db.commit()
    return PushResponse(results=results)


@app.get("/api/v1/sync/pull", response_model=PullResponse)
async def pull(after_seq: int = Query(default=0, ge=0), principal: Principal = Depends(current_principal), db: Session = Depends(get_db)) -> PullResponse:
    store, events, customers, cursor = get_ledger_service(db).pull(store_id(principal), after_seq)
    return PullResponse(store=store, events=events, customers=customers, next_cursor=cursor)


@app.get("/api/v1/customers", response_model=list[Customer])
async def list_customers(query: str | None = Query(default=None, max_length=80), principal: Principal = Depends(current_principal), db: Session = Depends(get_db)) -> list[Customer]:
    return get_ledger_service(db).list_customers(store_id(principal), query)


@app.get("/api/v1/customers/{customer_id}", response_model=Customer)
async def get_customer(customer_id: UUID, principal: Principal = Depends(current_principal), db: Session = Depends(get_db)) -> Customer:
    customer = get_ledger_service(db).get_customer(store_id(principal), str(customer_id))
    if customer is None:
        raise HTTPException(status_code=404, detail="Customer not found")
    return customer


@app.post("/api/v1/customers/{customer_id}/archive", response_model=Customer)
async def archive_customer(customer_id: UUID, principal: Principal = Depends(current_principal), db: Session = Depends(get_db)) -> Customer:
    customer = get_ledger_service(db).archive_customer(store_id(principal), str(customer_id))
    if customer is None:
        raise HTTPException(status_code=404, detail="Customer not found")
    if STORAGE_BACKEND != "firestore":
        db.commit()
    return customer


@app.get("/api/v1/ledger/customers/{customer_id}")
async def customer_ledger(customer_id: UUID, principal: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    service = get_ledger_service(db)
    if service.get_customer(store_id(principal), str(customer_id)) is None:
        raise HTTPException(status_code=404, detail="Customer not found")
    return service.customer_ledger(store_id(principal), str(customer_id))


@app.get("/api/v1/dashboard/summary", response_model=DashboardSummary)
async def dashboard_summary(principal: Principal = Depends(current_principal), db: Session = Depends(get_db)) -> DashboardSummary:
    return get_ledger_service(db).summary(store_id(principal))
