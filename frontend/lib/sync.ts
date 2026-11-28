import { db } from "./db";

const API = process.env.NEXT_PUBLIC_API_BASE_URL || "/api/v1";
const STORE = "11111111-1111-4111-8111-111111111111";

export async function syncPendingEvents() {
  const pending = await db.outbox.toArray();
  const ledgerPending = pending.filter((item) => item.eventType !== "inventory");
  let synced = 0;
  let failed = 0;
  if (ledgerPending.length) {
    const events = await Promise.all(ledgerPending.map((item) => db.ledgerTransactions.get(item.eventId)));
    const presentEvents = events.filter((event): event is NonNullable<typeof event> => Boolean(event));
    const payload = presentEvents.map((event) => ({ ...event, store_id: event.storeId, customer_id: event.customerId, amount_minor: event.amountMinor, occurred_at: event.occurredAt, device_id: event.deviceId }));
    try {
      const response = await fetch(`${API}/sync/push`, { method: "POST", headers: { "content-type": "application/json", "x-store-id": STORE }, body: JSON.stringify({ events: payload }) });
      if (!response.ok) throw new Error(`sync failed: ${response.status}`);
      const result: { results: Array<{ id: string; status: string; reason?: string }> } = await response.json();
      await db.transaction("rw", db.ledgerTransactions, db.outbox, async () => {
        for (const item of result.results) {
          if (item.status === "accepted" || item.status === "duplicate") { await db.ledgerTransactions.update(item.id, { syncState: "SYNCED" }); await db.outbox.where("eventId").equals(item.id).delete(); synced += 1; }
          else { await db.outbox.where("eventId").equals(item.id).modify({ attempts: (pending.find((p) => p.eventId === item.id)?.attempts ?? 0) + 1, lastError: item.reason }); failed += 1; }
        }
      });
    } catch (error) {
      failed = ledgerPending.length;
      await db.outbox.bulkPut(ledgerPending.map((item) => ({ ...item, attempts: item.attempts + 1, lastError: error instanceof Error ? error.message : "Network unavailable" })));
    }
  }
  try {
    const metadata = await db.syncMetadata.get("device");
    const pull = await fetch(`${API}/sync/pull?after_seq=${metadata?.lastPullCursor ?? 0}`, { headers: { "x-store-id": STORE } });
    if (pull.ok) {
      const result: { events: Array<{ id: string; store_id: string; customer_id: string; type: "CREDIT" | "PAYMENT"; amount_minor: number; note?: string; occurred_at: string; device_id: string }>; next_cursor: number } = await pull.json();
      await db.transaction("rw", db.ledgerTransactions, db.syncMetadata, async () => {
        for (const raw of result.events) await db.ledgerTransactions.put({ id: raw.id, storeId: raw.store_id, customerId: raw.customer_id, type: raw.type, amountMinor: raw.amount_minor, note: raw.note, occurredAt: raw.occurred_at, deviceId: raw.device_id, syncState: "SYNCED" });
        await db.syncMetadata.put({ id: "device", deviceId: metadata?.deviceId ?? "", lastPullCursor: result.next_cursor, lastSuccessfulSyncAt: new Date().toISOString() });
      });
    }
  } catch { /* Pull is best effort; local events stay durable. */ }
  return { synced, failed };
}
