import { db } from "./db";
import { getSession } from "./session";

const API = process.env.NEXT_PUBLIC_API_BASE_URL || "/api/v1";
const MAX_BACKOFF_MS = 5 * 60 * 1000;

const nextAttempt = (attempts: number) => new Date(Date.now() + Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.min(attempts, 8))).toISOString();

export async function getPendingSyncCount(storeId?: string): Promise<number> {
  const items = await db.outbox.toArray();
  if (!storeId) return items.length;
  let count = 0;
  for (const item of items) {
    const id = item.entityId ?? item.eventId;
    const record =
      (await db.ledgerTransactions.get(id)) ??
      (await db.customers.get(id)) ??
      (await db.products.get(id)) ??
      (await db.stockMovements.get(id)) ??
      (await db.bills.get(id));
    if (!record || record.storeId === storeId) count += 1;
  }
  return count;
}

export async function syncPendingEvents(force = false): Promise<{ synced: number; pulled: number; failed: number; skipped: boolean; error?: string }> {
  const session = await getSession();
  if (!session) return { synced: 0, pulled: 0, failed: 0, skipped: true };
  const now = new Date().toISOString();
  const allOutbox = await db.outbox.toArray();
  const activeItems: typeof allOutbox = [];
  const orphanedIds: string[] = [];

  for (const item of allOutbox) {
    if (!force && item.nextAttemptAt && item.nextAttemptAt > now) continue;
    const id = item.entityId ?? item.eventId;
    if (item.eventType === "store_update") {
      if (id === session.storeId && (await db.stores.get(id))) activeItems.push(item);
      continue;
    }
    if (item.eventType === "customer_archive") {
      const cust = await db.customers.get(id);
      if (!cust) orphanedIds.push(item.id);
      else if (cust.storeId === session.storeId) activeItems.push(item);
      continue;
    }
    const record =
      item.eventType === "customer_create"
        ? await db.customers.get(id)
        : item.eventType === "product_create"
          ? await db.products.get(id)
          : item.eventType === "stock_movement"
            ? await db.stockMovements.get(id)
            : item.eventType === "bill_create"
              ? await db.bills.get(id)
              : await db.ledgerTransactions.get(item.eventId);
    if (!record) orphanedIds.push(item.id);
    else if (record.storeId === session.storeId) activeItems.push(item);
  }

  if (orphanedIds.length) {
    await db.outbox.bulkDelete(orphanedIds);
  }
  const pending = activeItems;
  if (!pending.length) {
    try {
      const pullRes = await pullEvents(session);
      if (!pullRes.ok) {
        return { synced: 0, pulled: 0, failed: 1, skipped: false, error: pullRes.status === 401 ? "Session expired — sign in again" : "Could not reach server" };
      }
      return { synced: 0, pulled: pullRes.pulled, failed: 0, skipped: false };
    } catch (err) {
      return { synced: 0, pulled: 0, failed: 1, skipped: false, error: err instanceof Error ? err.message : "Network unavailable" };
    }
  }
  const ledgerItems = pending.filter((item) => item.eventType === "ledger" || !item.eventType);
  const storeUpdates = pending.filter((item) => item.eventType === "store_update");
  const customerCreates = pending.filter((item) => item.eventType === "customer_create");
  const customerArchives = pending.filter((item) => item.eventType === "customer_archive");
  const productCreates = pending.filter((item) => item.eventType === "product_create");
  const stockItems = pending.filter((item) => item.eventType === "stock_movement");
  const billItems = pending.filter((item) => item.eventType === "bill_create");
  const latestStoreId = storeUpdates.length ? (storeUpdates[storeUpdates.length - 1].entityId ?? storeUpdates[storeUpdates.length - 1].eventId) : null;
  const storeRow = latestStoreId ? await db.stores.get(latestStoreId) : null;
  const store = storeRow ? { id: storeRow.id, name: storeRow.name, preferred_language: storeRow.preferredLanguage } : undefined;
  const events = (await Promise.all(ledgerItems.map((item) => db.ledgerTransactions.get(item.eventId)))).filter(Boolean).map((event) => ({ id: event!.id, store_id: event!.storeId, customer_id: event!.customerId, type: event!.type, amount_minor: event!.amountMinor, note: event!.note, occurred_at: event!.occurredAt, device_id: event!.deviceId }));
  const customers = (await Promise.all(customerCreates.map((item) => db.customers.get(item.entityId ?? item.eventId)))).filter(Boolean).map((customer) => ({ id: customer!.id, store_id: customer!.storeId, name: customer!.name, phone: customer!.phone }));
  const archives = customerArchives.map((item) => ({ id: item.entityId ?? item.eventId }));
  const products = (await Promise.all(productCreates.map((item) => db.products.get(item.entityId ?? item.eventId)))).filter(Boolean).map((product) => ({ id: product!.id, store_id: product!.storeId, name: product!.name, tamil_name: product!.tamilName, category: product!.category, unit: product!.unit, selling_price_minor: product!.sellingPriceMinor, cost_price_minor: product!.costPriceMinor, stock_threshold: product!.stockThreshold }));
  const stockMovements = (await Promise.all(stockItems.map((item) => db.stockMovements.get(item.entityId ?? item.eventId)))).filter(Boolean).map((movement) => ({ id: movement!.id, store_id: movement!.storeId, product_id: movement!.productId, type: movement!.type, quantity: movement!.quantity, unit: movement!.unit, note: movement!.note, occurred_at: movement!.occurredAt, device_id: movement!.deviceId }));
  const bills = (await Promise.all(billItems.map((item) => db.bills.get(item.entityId ?? item.eventId)))).filter(Boolean).map((bill) => ({ id: bill!.id, store_id: bill!.storeId, customer_id: bill!.customerId, lines: bill!.lines, total_minor: bill!.totalMinor, created_at: bill!.createdAt, device_id: bill!.deviceId }));
  const headers = { "content-type": "application/json", authorization: `Bearer ${session.accessToken}` };
  await db.transaction("rw", [db.ledgerTransactions, db.customers, db.products, db.stockMovements, db.bills], async () => {
    for (const item of pending) {
      await db.ledgerTransactions.update(item.eventId, { syncState: "SYNCING" });
      await db.customers.update(item.entityId ?? item.eventId, { syncState: "SYNCING" });
      await db.products.update(item.entityId ?? item.eventId, { syncState: "SYNCING" });
      await db.stockMovements.update(item.entityId ?? item.eventId, { syncState: "SYNCING" });
      await db.bills.update(item.entityId ?? item.eventId, { syncState: "SYNCING" });
    }
  });
  try {
    const response = await fetch(`${API}/sync/push`, { method: "POST", headers, body: JSON.stringify({ store, events, customers, customer_archives: archives, products, stock_movements: stockMovements, bills }) });
    if (!response.ok) throw new Error(`sync failed: ${response.status}`);
    const result: { results: Array<{ id: string; status: string; reason?: string }> } = await response.json();
    let synced = 0;
    await db.transaction("rw", [db.ledgerTransactions, db.customers, db.products, db.stockMovements, db.bills, db.outbox], async () => {
      for (const item of result.results) {
        const matching = pending.filter((pendingItem) => (pendingItem.entityId ?? pendingItem.eventId) === item.id);
        if (item.status === "accepted" || item.status === "duplicate") {
          await db.ledgerTransactions.update(item.id, { syncState: "SYNCED" });
          await db.customers.update(item.id, { syncState: "SYNCED" });
          await db.products.update(item.id, { syncState: "SYNCED" });
          await db.stockMovements.update(item.id, { syncState: "SYNCED" });
          await db.bills.update(item.id, { syncState: "SYNCED" });
          for (const pendingItem of matching) await db.outbox.delete(pendingItem.id);
          synced += 1;
        } else {
          for (const pendingItem of matching) await db.outbox.update(pendingItem.id, { attempts: pendingItem.attempts + 1, nextAttemptAt: nextAttempt(pendingItem.attempts), lastError: item.reason ?? "needs review" });
          if (item.reason === "idempotency_conflict" || item.reason === "store_not_authorised" || item.reason === "customer_not_found") {
            await db.ledgerTransactions.update(item.id, { syncState: "NEEDS_REVIEW" });
            await db.customers.update(item.id, { syncState: "NEEDS_REVIEW" });
          } else {
            await db.ledgerTransactions.update(item.id, { syncState: "PENDING" });
            await db.customers.update(item.id, { syncState: "PENDING" });
          }
        }
      }
    });
    const pullRes = await pullEvents(session);
    return { synced, pulled: pullRes.pulled, failed: result.results.filter((item) => item.status === "rejected").length, skipped: false };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Network unavailable";
    await db.transaction("rw", [db.outbox, db.ledgerTransactions, db.customers, db.products, db.stockMovements, db.bills], async () => {
      for (const item of pending) {
        await db.outbox.update(item.id, { attempts: item.attempts + 1, nextAttemptAt: nextAttempt(item.attempts), lastError: message });
        await db.ledgerTransactions.update(item.eventId, { syncState: "PENDING" });
        await db.customers.update(item.entityId ?? item.eventId, { syncState: "PENDING" });
        await db.products.update(item.entityId ?? item.eventId, { syncState: "PENDING" });
        await db.stockMovements.update(item.entityId ?? item.eventId, { syncState: "PENDING" });
        await db.bills.update(item.entityId ?? item.eventId, { syncState: "PENDING" });
      }
    });
    return { synced: 0, pulled: 0, failed: pending.length, skipped: false, error: message };
  }
}

export async function pullEvents(session: NonNullable<Awaited<ReturnType<typeof getSession>>>): Promise<{ ok: boolean; pulled: number; status?: number }> {
  const metaKey = `device:${session.storeId}`;
  const metadata = await db.syncMetadata.get(metaKey);
  const response = await fetch(`${API}/sync/pull?after_seq=${metadata?.lastPullCursor ?? 0}`, { headers: { authorization: `Bearer ${session.accessToken}` } });
  if (!response.ok) return { ok: false, pulled: 0, status: response.status };
  const result: {
    store?: { id: string; name: string; preferred_language: "ta" | "en" } | null;
    events: Array<{ id: string; store_id: string; customer_id: string; type: "CREDIT" | "PAYMENT"; amount_minor: number; note?: string; occurred_at: string; device_id: string }>;
    customers?: Array<{ id: string; store_id: string; name: string; phone?: string; created_at: string; archived_at?: string }>;
    next_cursor: number;
  } = await response.json();
  await db.transaction("rw", db.ledgerTransactions, db.customers, db.stores, db.syncMetadata, async () => {
    if (result.store) {
      const existingStore = await db.stores.get(result.store.id);
      await db.stores.put({
        id: result.store.id,
        name: result.store.name,
        ownerName: existingStore?.ownerName ?? "Owner",
        preferredLanguage: result.store.preferred_language,
        pinHash: existingStore?.pinHash,
        createdAt: existingStore?.createdAt ?? new Date().toISOString(),
      });
    }
    for (const rawCustomer of result.customers ?? []) {
      const existing = await db.customers.get(rawCustomer.id);
      if (!existing || existing.syncState === "SYNCED" || !existing.syncState) {
        await db.customers.put({ id: rawCustomer.id, storeId: rawCustomer.store_id, name: rawCustomer.name, phone: rawCustomer.phone, createdAt: rawCustomer.created_at, archivedAt: rawCustomer.archived_at, syncState: "SYNCED" });
      }
    }
    for (const raw of result.events) {
      const existing = await db.ledgerTransactions.get(raw.id);
      if (!existing || existing.syncState === "SYNCED") {
        await db.ledgerTransactions.put({ id: raw.id, storeId: raw.store_id, customerId: raw.customer_id, type: raw.type, amountMinor: raw.amount_minor, note: raw.note, occurredAt: raw.occurred_at, deviceId: raw.device_id, syncState: "SYNCED" });
      }
    }
    await db.syncMetadata.put({ id: metaKey as "device", deviceId: session.deviceId, lastPullCursor: result.next_cursor, lastSuccessfulSyncAt: new Date().toISOString() });
  });
  return { ok: true, pulled: result.events.length };
}
