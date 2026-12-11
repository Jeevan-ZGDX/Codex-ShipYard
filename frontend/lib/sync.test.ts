import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  stores: new Map<string, Record<string, unknown>>(),
  customers: new Map<string, Record<string, unknown>>(),
  ledgerTransactions: new Map<string, Record<string, unknown>>(),
  outbox: new Map<string, Record<string, unknown>>(),
  syncMetadata: new Map<string, Record<string, unknown>>(),
  products: new Map<string, Record<string, unknown>>(),
  stockMovements: new Map<string, Record<string, unknown>>(),
  bills: new Map<string, Record<string, unknown>>(),
}));

function makeTable(map: Map<string, Record<string, unknown>>) {
  return {
    toArray: vi.fn(async () => Array.from(map.values())),
    get: vi.fn(async (id: string) => map.get(id)),
    put: vi.fn(async (row: Record<string, unknown>) => {
      map.set(String(row.id), row);
    }),
    update: vi.fn(async (id: string, patch: Record<string, unknown>) => {
      const existing = map.get(id);
      if (!existing) return 0;
      map.set(id, { ...existing, ...patch });
      return 1;
    }),
    delete: vi.fn(async (id: string) => {
      map.delete(id);
    }),
    bulkDelete: vi.fn(async (ids: string[]) => {
      for (const id of ids) map.delete(id);
    }),
  };
}

vi.mock("./db", () => ({
  db: {
    stores: makeTable(state.stores),
    customers: makeTable(state.customers),
    ledgerTransactions: makeTable(state.ledgerTransactions),
    outbox: makeTable(state.outbox),
    syncMetadata: makeTable(state.syncMetadata),
    products: makeTable(state.products),
    stockMovements: makeTable(state.stockMovements),
    bills: makeTable(state.bills),
    transaction: vi.fn(async (...args: unknown[]) => (args[args.length - 1] as () => Promise<void>)()),
  },
}));

vi.mock("./session", () => ({
  getSession: vi.fn(async () => ({
    accessToken: "demo-development-token",
    userId: "user-1",
    storeId: "store-1",
    deviceId: "device-1",
    provider: "demo",
  })),
}));

import { pullEvents, syncPendingEvents } from "./sync";

describe("cloud-ledger sync state machine", () => {
  beforeEach(() => {
    state.customers.clear();
    state.ledgerTransactions.clear();
    state.outbox.clear();
    state.syncMetadata.clear();
    vi.restoreAllMocks();
  });

  it("preserves pending outbox items with backoff on network failure", async () => {
    state.ledgerTransactions.set("evt-1", {
      id: "evt-1",
      storeId: "store-1",
      customerId: "cust-1",
      type: "CREDIT",
      amountMinor: 5000,
      occurredAt: "2026-01-01T00:00:00.000Z",
      deviceId: "device-1",
      syncState: "PENDING",
    });
    state.outbox.set("out-1", {
      id: "out-1",
      eventId: "evt-1",
      eventType: "ledger",
      attempts: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
    });

    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("Network offline");
    }));

    const result = await syncPendingEvents();
    expect(result).toEqual({ synced: 0, pulled: 0, failed: 1, skipped: false, error: "Network offline" });
    expect(state.ledgerTransactions.get("evt-1")?.syncState).toBe("PENDING");
    expect(state.outbox.get("out-1")?.attempts).toBe(1);
    expect(state.outbox.get("out-1")?.lastError).toBe("Network offline");
    expect(typeof state.outbox.get("out-1")?.nextAttemptAt).toBe("string");
  });

  it("marks idempotency_conflict events as NEEDS_REVIEW and keeps outbox record", async () => {
    state.ledgerTransactions.set("evt-2", {
      id: "evt-2",
      storeId: "store-1",
      customerId: "cust-1",
      type: "PAYMENT",
      amountMinor: 2500,
      occurredAt: "2026-01-01T00:00:00.000Z",
      deviceId: "device-1",
      syncState: "PENDING",
    });
    state.outbox.set("out-2", {
      id: "out-2",
      eventId: "evt-2",
      eventType: "ledger",
      attempts: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
    });

    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("/sync/push")) {
        return new Response(JSON.stringify({ results: [{ id: "evt-2", status: "rejected", reason: "idempotency_conflict" }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ events: [], customers: [], next_cursor: 0 }), { status: 200 });
    }));

    const result = await syncPendingEvents();
    expect(result).toEqual({ synced: 0, pulled: 0, failed: 1, skipped: false });
    expect(state.ledgerTransactions.get("evt-2")?.syncState).toBe("NEEDS_REVIEW");
    expect(state.outbox.has("out-2")).toBe(true);
  });

  it("hydrates remote customers and ledger events on pull while preserving local pending records", async () => {
    state.customers.set("cust-local", {
      id: "cust-local",
      storeId: "store-1",
      name: "Local Pending Name",
      createdAt: "2026-01-01T00:00:00.000Z",
      syncState: "PENDING",
    });

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      customers: [
        { id: "cust-local", store_id: "store-1", name: "Old Cloud Name", created_at: "2026-01-01T00:00:00.000Z" },
        { id: "cust-remote", store_id: "store-1", name: "கார்த்திக்", phone: "+919876543210", created_at: "2026-01-02T00:00:00.000Z" },
      ],
      events: [
        { id: "evt-remote", store_id: "store-1", customer_id: "cust-remote", type: "CREDIT", amount_minor: 9000, occurred_at: "2026-01-02T00:00:00.000Z", device_id: "device-2" },
      ],
      next_cursor: 7,
    }), { status: 200 })));

    await pullEvents({
      accessToken: "demo-development-token",
      userId: "user-1",
      storeId: "store-1",
      deviceId: "device-1",
    });

    expect(state.customers.get("cust-local")?.name).toBe("Local Pending Name");
    expect(state.customers.get("cust-remote")?.name).toBe("கார்த்திக்");
    expect(state.customers.get("cust-remote")?.syncState).toBe("SYNCED");
    expect(state.ledgerTransactions.get("evt-remote")?.amountMinor).toBe(9000);
    expect(state.syncMetadata.get("device:store-1")?.lastPullCursor).toBe(7);
  });
});
