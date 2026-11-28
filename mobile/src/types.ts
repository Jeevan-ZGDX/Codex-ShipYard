export type Language = "ta" | "en";
export type LedgerType = "CREDIT" | "PAYMENT";
export type SyncState = "PENDING" | "SYNCED";
export type Customer = { id: string; name: string; phone: string };
export type LedgerEvent = { id: string; customerId: string; type: LedgerType; amountMinor: number; note: string; occurredAt: string; syncState: SyncState };
export type StoreData = { customers: Customer[]; events: LedgerEvent[]; outbox: string[]; language: Language };
