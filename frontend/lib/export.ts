import { db } from "./db";

function csvCell(value: unknown) { return `"${String(value ?? "").replaceAll('"', '""')}"`; }

export async function exportLedgerCsv() {
  const [customers, events] = await Promise.all([db.customers.toArray(), db.ledgerTransactions.toArray()]);
  const customerNames = new Map(customers.map((customer) => [customer.id, customer.name]));
  const rows = [
    ["customer", "customer_id", "type", "amount_minor", "amount_rupees", "note", "occurred_at", "sync_state"],
    ...events.map((event) => [customerNames.get(event.customerId), event.customerId, event.type, event.amountMinor, (event.amountMinor / 100).toFixed(2), event.note, event.occurredAt, event.syncState]),
  ];
  const blob = new Blob([rows.map((row) => row.map(csvCell).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = `tamil-khata-${new Date().toISOString().slice(0, 10)}.csv`; anchor.click(); URL.revokeObjectURL(url);
}
