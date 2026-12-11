import { describe, expect, it } from "vitest";
import { balanceFor, calculateDaySummary } from "./db";
import type { Bill, DaySession, LedgerEvent, Product } from "./types";
import { normalizePhone } from "./phone";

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

describe("customer utilities", () => {
  it("normalizes Indian phone numbers for reminders", () => {
    expect(normalizePhone("9876543210")).toBe("+919876543210");
    expect(normalizePhone("+91 9876543210")).toBe("+919876543210");
  });
});

describe("daily profit and loss calculation", () => {
  const session: DaySession = {
    id: "day-1",
    storeId: "store",
    date: "2026-12-11",
    startedAt: "2026-12-11T04:00:00.000Z",
    endedAt: "2026-12-11T16:00:00.000Z",
    status: "CLOSED",
  };

  it("computes profit from bills minus product cost", () => {
    const products: Product[] = [
      { id: "p1", storeId: "store", name: "Rice", category: "Grocery", unit: "kg", sellingPriceMinor: 6000, costPriceMinor: 4500, stockThreshold: 5, createdAt: "2026-12-11T00:00:00.000Z" },
    ];
    const bills: Bill[] = [
      { id: "b1", storeId: "store", lines: [{ productId: "p1", name: "Rice", quantity: 2, unit: "kg", unitPriceMinor: 6000, totalMinor: 12000 }], totalMinor: 12000, createdAt: "2026-12-11T06:00:00.000Z", deviceId: "device", syncState: "SYNCED" },
    ];
    const summary = calculateDaySummary({ session, events: [], bills, products });
    expect(summary.outcome).toBe("PROFIT");
    expect(summary.resultMinor).toBe(3000);
  });

  it("computes loss when credit given exceeds collections and no bills exist", () => {
    const events: LedgerEvent[] = [
      { ...base, id: "e1", type: "CREDIT", amountMinor: 10000, occurredAt: "2026-12-11T07:00:00.000Z" },
      { ...base, id: "e2", type: "PAYMENT", amountMinor: 4000, occurredAt: "2026-12-11T08:00:00.000Z" },
    ];
    const summary = calculateDaySummary({ session, events, bills: [], products: [] });
    expect(summary.outcome).toBe("LOSS");
    expect(summary.resultMinor).toBe(-6000);
  });
});
