import Dexie, { type Table } from "dexie";
import type { Bill, BillLine, Customer, DaySession, LedgerEvent, OutboxItem, Product, ProductUnit, StockMovement, StockMovementType, StoreProfile, SyncMetadata } from "./types";
import { getSession } from "./session";
import { normalizePhone } from "./phone";

class KhataDB extends Dexie {
  customers!: Table<Customer, string>;
  ledgerTransactions!: Table<LedgerEvent, string>;
  outbox!: Table<OutboxItem, string>;
  syncMetadata!: Table<SyncMetadata, string>;
  stores!: Table<StoreProfile, string>;
  products!: Table<Product, string>;
  stockMovements!: Table<StockMovement, string>;
  bills!: Table<Bill, string>;
  daySessions!: Table<DaySession, string>;
  constructor() {
    super("tamil-digital-khata");
    this.version(2).stores({ customers: "id, storeId, name, syncState", ledgerTransactions: "id, storeId, customerId, occurredAt, syncState", outbox: "id, eventId, entityId, createdAt, nextAttemptAt", syncMetadata: "id", stores: "id", products: "id, storeId, name, tamilName, category" });
    this.version(3).stores({ customers: "id, storeId, name, syncState", ledgerTransactions: "id, storeId, customerId, occurredAt, syncState", outbox: "id, eventId, entityId, createdAt, nextAttemptAt", syncMetadata: "id", stores: "id", products: "id, storeId, name, tamilName, category", stockMovements: "id, storeId, productId, occurredAt, syncState", bills: "id, storeId, createdAt, syncState" });
    this.version(4).stores({ customers: "id, storeId, name, syncState", ledgerTransactions: "id, storeId, customerId, occurredAt, syncState", outbox: "id, eventId, entityId, createdAt, nextAttemptAt", syncMetadata: "id", stores: "id", products: "id, storeId, name, tamilName, category", stockMovements: "id, storeId, productId, occurredAt, syncState", bills: "id, storeId, createdAt, syncState", daySessions: "id, storeId, date, status" });
  }
}

export const db = new KhataDB();
export const DEMO_STORE_ID = "11111111-1111-4111-8111-111111111111";

export async function seedDemoData() {
  const session = await getSession();
  const storeId = session?.storeId ?? DEMO_STORE_ID;
  const deviceId = session?.deviceId ?? crypto.randomUUID();
  const now = new Date().toISOString();
  if (!(await db.syncMetadata.get("device"))) {
    await db.syncMetadata.put({ id: "device", deviceId, lastPullCursor: 0 });
  }
  if (!(await db.stores.get(storeId))) {
    await db.stores.put({ id: storeId, name: "My Store", ownerName: "Owner", preferredLanguage: "ta", createdAt: now });
  }
}

export async function getStoreProfile(storeId?: string) {
  if (storeId) return db.stores.get(storeId);
  const session = await getSession();
  return db.stores.get(session?.storeId ?? DEMO_STORE_ID);
}

export async function saveStoreProfile(input: Pick<StoreProfile, "name" | "ownerName" | "preferredLanguage" | "pinHash">, storeId?: string) {
  const session = storeId ? null : await getSession();
  const id = storeId ?? session?.storeId ?? DEMO_STORE_ID;
  const now = new Date().toISOString();
  const profile: StoreProfile = { id, ...input, createdAt: now };
  const outbox: OutboxItem = { id: crypto.randomUUID(), eventId: id, entityId: id, eventType: "store_update", attempts: 0, createdAt: now, nextAttemptAt: now };
  await db.transaction("rw", db.stores, db.outbox, async () => {
    await db.stores.put(profile);
    await db.outbox.add(outbox);
  });
  return profile;
}

export async function archiveCustomer(customerId: string) {
  const now = new Date().toISOString();
  await db.transaction("rw", db.customers, db.outbox, async () => {
    await db.customers.update(customerId, { archivedAt: now, syncState: "PENDING" });
    await db.outbox.add({ id: crypto.randomUUID(), eventId: crypto.randomUUID(), entityId: customerId, eventType: "customer_archive", attempts: 0, createdAt: now, nextAttemptAt: now });
  });
}

export async function addLedgerEvent(input: Pick<LedgerEvent, "customerId" | "type" | "amountMinor" | "note" | "occurredAt">) {
  const session = await getSession();
  const event: LedgerEvent = { ...input, id: crypto.randomUUID(), storeId: session?.storeId ?? DEMO_STORE_ID, deviceId: session?.deviceId ?? crypto.randomUUID(), syncState: "PENDING" };
  const outbox: OutboxItem = { id: crypto.randomUUID(), eventId: event.id, attempts: 0, createdAt: new Date().toISOString() };
  await db.transaction("rw", db.ledgerTransactions, db.outbox, async () => { await db.ledgerTransactions.add(event); await db.outbox.add(outbox); });
  return event;
}

export async function createCustomer(input: Pick<Customer, "name" | "phone">) {
  const session = await getSession();
  const customer: Customer = { id: crypto.randomUUID(), storeId: session?.storeId ?? DEMO_STORE_ID, name: input.name, phone: normalizePhone(input.phone), createdAt: new Date().toISOString(), syncState: "PENDING" };
  const outbox: OutboxItem = { id: crypto.randomUUID(), eventId: customer.id, entityId: customer.id, eventType: "customer_create", attempts: 0, createdAt: customer.createdAt, nextAttemptAt: customer.createdAt };
  await db.transaction("rw", db.customers, db.outbox, async () => { await db.customers.add(customer); await db.outbox.add(outbox); });
  return customer;
}

export async function createProduct(input: { name: string; tamilName?: string; category: string; unit: ProductUnit; sellingPriceMinor: number; costPriceMinor: number; stockThreshold: number; openingStock: number }) {
  const session = await getSession();
  const storeId = session?.storeId ?? DEMO_STORE_ID;
  const now = new Date().toISOString();
  const product: Product = { id: crypto.randomUUID(), storeId, name: input.name, tamilName: input.tamilName, category: input.category, unit: input.unit, sellingPriceMinor: input.sellingPriceMinor, costPriceMinor: input.costPriceMinor, stockThreshold: input.stockThreshold, createdAt: now };
  const outbox: OutboxItem = { id: crypto.randomUUID(), eventId: product.id, entityId: product.id, eventType: "product_create", attempts: 0, createdAt: now, nextAttemptAt: now };
  await db.transaction("rw", db.products, db.stockMovements, db.outbox, async () => {
    await db.products.add(product);
    if (input.openingStock > 0) {
      const movement: StockMovement = { id: crypto.randomUUID(), storeId, productId: product.id, type: "OPENING", quantity: input.openingStock, unit: product.unit, note: "Opening stock", occurredAt: now, deviceId: session?.deviceId ?? crypto.randomUUID(), syncState: "PENDING" };
      await db.stockMovements.add(movement);
      await db.outbox.add({ id: crypto.randomUUID(), eventId: movement.id, entityId: movement.id, eventType: "stock_movement", attempts: 0, createdAt: now, nextAttemptAt: now });
    }
    await db.outbox.add(outbox);
  });
  return product;
}

export async function archiveProduct(productId: string) {
  await db.products.update(productId, { archivedAt: new Date().toISOString(), syncState: "PENDING" });
}

export async function addStockMovement(input: { productId: string; type: StockMovementType; quantity: number; unit: ProductUnit; note?: string }) {
  const session = await getSession();
  const movement: StockMovement = { id: crypto.randomUUID(), storeId: session?.storeId ?? DEMO_STORE_ID, ...input, occurredAt: new Date().toISOString(), deviceId: session?.deviceId ?? crypto.randomUUID(), syncState: "PENDING" };
  const outbox: OutboxItem = { id: crypto.randomUUID(), eventId: movement.id, entityId: movement.id, eventType: "stock_movement", attempts: 0, createdAt: movement.occurredAt, nextAttemptAt: movement.occurredAt };
  await db.transaction("rw", db.stockMovements, db.outbox, async () => { await db.stockMovements.add(movement); await db.outbox.add(outbox); });
  return movement;
}

export function stockFor(movements: StockMovement[], productId: string) {
  return movements.filter((movement) => movement.productId === productId).reduce((stock, movement) => stock + (movement.type === "STOCK_IN" || movement.type === "OPENING" ? movement.quantity : -movement.quantity), 0);
}

export async function createBill(lines: BillLine[], customerId?: string) {
  const session = await getSession();
  const now = new Date().toISOString();
  const bill: Bill = { id: crypto.randomUUID(), storeId: session?.storeId ?? DEMO_STORE_ID, customerId, lines, totalMinor: lines.reduce((sum, line) => sum + line.totalMinor, 0), createdAt: now, deviceId: session?.deviceId ?? crypto.randomUUID(), syncState: "PENDING" };
  const outbox: OutboxItem = { id: crypto.randomUUID(), eventId: bill.id, entityId: bill.id, eventType: "bill_create", attempts: 0, createdAt: now, nextAttemptAt: now };
  await db.transaction("rw", db.bills, db.stockMovements, db.outbox, async () => {
    await db.bills.add(bill);
    for (const line of lines) {
      const movement: StockMovement = { id: crypto.randomUUID(), storeId: bill.storeId, productId: line.productId, type: "STOCK_OUT", quantity: line.quantity, unit: line.unit, note: `Bill ${bill.id}`, occurredAt: now, deviceId: bill.deviceId, syncState: "PENDING" };
      await db.stockMovements.add(movement);
      await db.outbox.add({ id: crypto.randomUUID(), eventId: movement.id, entityId: movement.id, eventType: "stock_movement", attempts: 0, createdAt: now, nextAttemptAt: now });
    }
    await db.outbox.add(outbox);
  });
  return bill;
}

export function balanceFor(events: LedgerEvent[], customerId?: string) {
  return events.filter((e) => !customerId || e.customerId === customerId).reduce((sum, e) => sum + (e.type === "CREDIT" ? e.amountMinor : -e.amountMinor), 0);
}

export function formatRupees(amountMinor: number) { return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Math.max(0, amountMinor) / 100); }

const todayDateKey = () => new Date().toISOString().slice(0, 10);

export async function getTodayDaySession(storeId: string): Promise<DaySession | undefined> {
  const sessions = await db.daySessions.where("storeId").equals(storeId).toArray();
  const open = sessions.find((s) => s.status === "OPEN");
  if (open) return open;
  const today = todayDateKey();
  return sessions.filter((s) => s.date === today).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
}

export async function startDaySession(storeId: string): Promise<DaySession> {
  const existingOpen = (await db.daySessions.where("storeId").equals(storeId).toArray()).find((s) => s.status === "OPEN");
  if (existingOpen) return existingOpen;
  const session: DaySession = {
    id: crypto.randomUUID(),
    storeId,
    date: todayDateKey(),
    startedAt: new Date().toISOString(),
    status: "OPEN",
  };
  await db.daySessions.put(session);
  return session;
}

export async function endDaySession(sessionId: string): Promise<DaySession | undefined> {
  const existing = await db.daySessions.get(sessionId);
  if (!existing) return undefined;
  const updated: DaySession = { ...existing, endedAt: new Date().toISOString(), status: "CLOSED" };
  await db.daySessions.put(updated);
  return updated;
}

export function calculateDaySummary(input: {
  session: DaySession;
  events: LedgerEvent[];
  bills: Bill[];
  products: Product[];
}) {
  const startMs = new Date(input.session.startedAt).getTime();
  const endMs = input.session.endedAt ? new Date(input.session.endedAt).getTime() : Date.now();
  const inWindow = (iso: string) => {
    const ms = new Date(iso).getTime();
    return ms >= startMs && ms <= endMs;
  };

  const dayEvents = input.events.filter((e) => e.storeId === input.session.storeId && inWindow(e.occurredAt));
  const creditGivenMinor = dayEvents.filter((e) => e.type === "CREDIT").reduce((sum, e) => sum + e.amountMinor, 0);
  const collectedMinor = dayEvents.filter((e) => e.type === "PAYMENT").reduce((sum, e) => sum + e.amountMinor, 0);

  const productMap = new Map(input.products.map((p) => [p.id, p]));
  const dayBills = input.bills.filter((b) => b.storeId === input.session.storeId && inWindow(b.createdAt));
  const salesRevenueMinor = dayBills.reduce((sum, b) => sum + b.totalMinor, 0);
  const salesCostMinor = dayBills.reduce(
    (sum, bill) => sum + bill.lines.reduce((lineSum, line) => lineSum + line.quantity * (productMap.get(line.productId)?.costPriceMinor ?? 0), 0),
    0,
  );
  const billProfitMinor = salesRevenueMinor - salesCostMinor;
  const netCashFlowMinor = collectedMinor - creditGivenMinor;
  const resultMinor = dayBills.length > 0 ? billProfitMinor : netCashFlowMinor;
  const outcome: "PROFIT" | "LOSS" | "EVEN" = resultMinor > 0 ? "PROFIT" : resultMinor < 0 ? "LOSS" : "EVEN";

  return {
    creditGivenMinor,
    collectedMinor,
    salesRevenueMinor,
    salesCostMinor,
    billProfitMinor,
    netCashFlowMinor,
    resultMinor,
    outcome,
    billCount: dayBills.length,
  };
}
