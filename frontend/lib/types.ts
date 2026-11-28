export type Language = "ta" | "en";
export type LedgerType = "CREDIT" | "PAYMENT";
export type SyncState = "PENDING" | "SYNCING" | "SYNCED" | "NEEDS_REVIEW";
export type Customer = { id: string; storeId: string; name: string; phone?: string; archivedAt?: string; createdAt: string };
export type LedgerEvent = { id: string; storeId: string; customerId: string; type: LedgerType; amountMinor: number; note?: string; occurredAt: string; deviceId: string; syncState: SyncState };
export type OutboxItem = { id: string; eventId: string; attempts: number; createdAt: string; lastError?: string };
export type SyncMetadata = { id: "device"; deviceId: string; lastPullCursor: number; lastSuccessfulSyncAt?: string };
export type StoreProfile = { id: string; name: string; ownerName: string; preferredLanguage: Language; createdAt: string };
