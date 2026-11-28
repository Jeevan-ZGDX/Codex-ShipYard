import Dexie, { type Table } from "dexie";
import type { Customer, LedgerEvent, OutboxItem, Product, StockMovement, StoreProfile, SyncMetadata } from "./types";

class KhataDB extends Dexie {
  customers!: Table<Customer, string>;
  ledgerTransactions!: Table<LedgerEvent, string>;
  outbox!: Table<OutboxItem, string>;
  syncMetadata!: Table<SyncMetadata, string>;
  stores!: Table<StoreProfile, string>;
  products!: Table<Product, string>;
  stockMovements!: Table<StockMovement, string>;
  constructor() {
    super("tamil-digital-khata");
    this.version(1).stores({ customers: "id, storeId, name", ledgerTransactions: "id, storeId, customerId, occurredAt, syncState", outbox: "id, eventId, createdAt", syncMetadata: "id", stores: "id", products: "id, storeId, category, name", stockMovements: "id, storeId, productId, occurredAt, syncState" });
  }
}

export const db = new KhataDB();
export const DEMO_STORE_ID = "11111111-1111-4111-8111-111111111111";
export const DEVICE_ID = "22222222-2222-4222-8222-222222222222";
export const DEMO_RAVI_ID = "33333333-3333-4333-8333-111111111111";
export const DEMO_MEENA_ID = "33333333-3333-4333-8333-222222222222";
export const DEMO_SURESH_ID = "33333333-3333-4333-8333-333333333333";

export async function seedDemoData() {
  if (await db.customers.count()) {
    const now = new Date().toISOString();
    if (!(await db.stores.get(DEMO_STORE_ID))) await db.stores.put({ id: DEMO_STORE_ID, name: "Sri Lakshmi Stores", ownerName: "ரவி", preferredLanguage: "ta", createdAt: now });
    if (!(await db.syncMetadata.get("device"))) await db.syncMetadata.put({ id: "device", deviceId: DEVICE_ID, lastPullCursor: 0 });
    return;
  }
  const now = new Date().toISOString();
  await db.customers.bulkAdd([
    { id: DEMO_RAVI_ID, storeId: DEMO_STORE_ID, name: "ரவி", phone: "9876543210", createdAt: now },
    { id: DEMO_MEENA_ID, storeId: DEMO_STORE_ID, name: "மீனா", phone: "9876501234", createdAt: now },
    { id: DEMO_SURESH_ID, storeId: DEMO_STORE_ID, name: "சுரேஷ்", phone: "9840011223", createdAt: now },
  ]);
  await db.stores.put({ id: DEMO_STORE_ID, name: "Sri Lakshmi Stores", ownerName: "ரவி", preferredLanguage: "ta", createdAt: now });
  await db.syncMetadata.put({ id: "device", deviceId: DEVICE_ID, lastPullCursor: 0 });
  await addLedgerEvent({ customerId: DEMO_RAVI_ID, type: "CREDIT", amountMinor: 125000, note: "மளிகை பொருட்கள்", occurredAt: now });
  await addLedgerEvent({ customerId: DEMO_RAVI_ID, type: "PAYMENT", amountMinor: 50000, note: "", occurredAt: now });
  await addLedgerEvent({ customerId: DEMO_MEENA_ID, type: "CREDIT", amountMinor: 74000, note: "", occurredAt: now });
}

export async function getStoreProfile() {
  return db.stores.get(DEMO_STORE_ID);
}

export async function saveStoreProfile(input: Pick<StoreProfile, "name" | "ownerName" | "preferredLanguage">) {
  const profile: StoreProfile = { id: DEMO_STORE_ID, ...input, createdAt: new Date().toISOString() };
  await db.stores.put(profile);
  return profile;
}

export async function archiveCustomer(customerId: string) {
  await db.customers.update(customerId, { archivedAt: new Date().toISOString() });
}

export function stockFor(movements: StockMovement[], productId?: string) {
  return movements.filter((movement) => !productId || movement.productId === productId).reduce((total, movement) => {
    const positive = movement.type === "OPENING" || movement.type === "STOCK_IN" || movement.type === "ADJUSTMENT";
    return total + (positive ? movement.quantity : -movement.quantity);
  }, 0);
}

export async function createProduct(input: Pick<Product, "name" | "tamilName" | "category" | "unit" | "sellingPriceMinor" | "costPriceMinor" | "stockThreshold"> & { openingStock?: number }) {
  const now = new Date().toISOString();
  const product: Product = { id: crypto.randomUUID(), storeId: DEMO_STORE_ID, ...input, createdAt: now };
  const movement: StockMovement | undefined = input.openingStock && input.openingStock > 0 ? { id: crypto.randomUUID(), storeId: DEMO_STORE_ID, productId: product.id, type: "OPENING", quantity: input.openingStock, unit: input.unit, occurredAt: now, deviceId: DEVICE_ID, syncState: "PENDING" } : undefined;
  await db.transaction("rw", db.products, db.stockMovements, db.outbox, async () => {
    await db.products.add(product);
    if (movement) { await db.stockMovements.add(movement); await db.outbox.add({ id: crypto.randomUUID(), eventId: movement.id, eventType: "inventory", attempts: 0, createdAt: now }); }
  });
  return product;
}

export async function addStockMovement(input: Pick<StockMovement, "productId" | "type" | "quantity" | "unit" | "note">) {
  const movement: StockMovement = { ...input, id: crypto.randomUUID(), storeId: DEMO_STORE_ID, occurredAt: new Date().toISOString(), deviceId: DEVICE_ID, syncState: "PENDING" };
  await db.transaction("rw", db.stockMovements, db.outbox, async () => { await db.stockMovements.add(movement); await db.outbox.add({ id: crypto.randomUUID(), eventId: movement.id, eventType: "inventory", attempts: 0, createdAt: movement.occurredAt }); });
  return movement;
}

export async function addLedgerEvent(input: Pick<LedgerEvent, "customerId" | "type" | "amountMinor" | "note" | "occurredAt">) {
  const event: LedgerEvent = { ...input, id: crypto.randomUUID(), storeId: DEMO_STORE_ID, deviceId: DEVICE_ID, syncState: "PENDING" };
  const outbox: OutboxItem = { id: crypto.randomUUID(), eventId: event.id, attempts: 0, createdAt: new Date().toISOString() };
  await db.transaction("rw", db.ledgerTransactions, db.outbox, async () => { await db.ledgerTransactions.add(event); await db.outbox.add(outbox); });
  return event;
}

export function balanceFor(events: LedgerEvent[], customerId?: string) {
  return events.filter((e) => !customerId || e.customerId === customerId).reduce((sum, e) => sum + (e.type === "CREDIT" ? e.amountMinor : -e.amountMinor), 0);
}

export function formatRupees(amountMinor: number) { return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Math.max(0, amountMinor) / 100); }
