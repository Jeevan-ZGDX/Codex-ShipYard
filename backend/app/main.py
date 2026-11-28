from uuid import UUID
from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from .schemas import PullResponse, PushRequest, PushResponse
from .service import LedgerService

DEMO_STORE_ID = UUID("11111111-1111-4111-8111-111111111111")
app = FastAPI(title="Tamil Digital Khata API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
service = LedgerService(DEMO_STORE_ID)

@app.get("/health")
def health(): return {"status": "ok", "environment": "development"}

def authorised_store(x_store_id: UUID | None) -> UUID:
    if x_store_id != DEMO_STORE_ID:
        raise HTTPException(status_code=403, detail="Store access denied")
    return x_store_id

@app.post("/api/v1/sync/push", response_model=PushResponse)
def push(payload: PushRequest, x_store_id: UUID | None = Header(default=None)):
    authorised_store(x_store_id)
    return {"results": service.push(payload.events)}

@app.get("/api/v1/sync/pull", response_model=PullResponse)
def pull(after_seq: int = Query(default=0, ge=0), x_store_id: UUID | None = Header(default=None)):
    authorised_store(x_store_id)
    items, cursor = service.pull(after_seq)
    return {"events": [item.event for item in items], "next_cursor": cursor}
