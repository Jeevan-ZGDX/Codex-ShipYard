import { describe, expect, it } from "vitest";
import { balanceFor, stockFor } from "./db";
import type { LedgerEvent, StockMovement } from "./types";

const base = { storeId: "store", customerId: "customer", deviceId: "device", occurredAt: "2026-01-01T00:00:00.000Z", syncState: "SYNCED" as const };
describe("ledger arithmetic", () => {
  it("derives outstanding from append-only events in paise", () => {
    const events: LedgerEvent[] = [
      { ...base, id: "1", type: "CREDIT", amountMinor: 12500 },
      { ...base, id: "2", type: "PAYMENT", amountMinor: 5000 },
    ];
    expect(balanceFor(events, "customer")).toBe(7500);
  });
  it("can calculate a store total from multiple customers", () => {
    const events: LedgerEvent[] = [
      { ...base, id: "1", customerId: "a", type: "CREDIT", amountMinor: 1000 },
      { ...base, id: "2", customerId: "b", type: "CREDIT", amountMinor: 2500 },
    ];
    expect(balanceFor(events)).toBe(3500);
  });
});

describe("inventory arithmetic", () => {
  it("derives stock from append-only movements", () => {
    const movements: StockMovement[] = [
      { id: "1", storeId: "store", productId: "product", type: "OPENING", quantity: 12, unit: "packet", occurredAt: "2026-01-01T00:00:00.000Z", deviceId: "device", syncState: "SYNCED" },
      { id: "2", storeId: "store", productId: "product", type: "STOCK_IN", quantity: 5, unit: "packet", occurredAt: "2026-01-02T00:00:00.000Z", deviceId: "device", syncState: "PENDING" },
      { id: "3", storeId: "store", productId: "product", type: "STOCK_OUT", quantity: 4, unit: "packet", occurredAt: "2026-01-03T00:00:00.000Z", deviceId: "device", syncState: "PENDING" },
    ];
    expect(stockFor(movements, "product")).toBe(13);
  });
});
