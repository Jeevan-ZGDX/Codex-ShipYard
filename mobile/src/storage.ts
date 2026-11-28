import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Customer, LedgerEvent, StoreData } from "./types";

const KEY = "tamil-digital-khata.mobile.v1";
const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const now = () => new Date().toISOString();
export const balanceFor = (events: LedgerEvent[], customerId?: string) => events.filter((event) => !customerId || event.customerId === customerId).reduce((sum, event) => sum + (event.type === "CREDIT" ? event.amountMinor : -event.amountMinor), 0);
export const formatRupees = (minor: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Math.max(0, minor) / 100);
export async function loadStore(): Promise<StoreData> { const raw = await AsyncStorage.getItem(KEY); if (raw) return JSON.parse(raw) as StoreData; const data: StoreData = { language: "ta", outbox: [], customers: [{ id: "c-ravi", name: "ரவி", phone: "9876543210" }, { id: "c-meena", name: "மீனா", phone: "9876501234" }, { id: "c-suresh", name: "சுரேஷ்", phone: "9840011223" }], events: [] }; const timestamp = now(); data.events = [{ id: uid(), customerId: "c-ravi", type: "CREDIT", amountMinor: 125000, note: "மளிகை பொருட்கள்", occurredAt: timestamp, syncState: "PENDING" }, { id: uid(), customerId: "c-ravi", type: "PAYMENT", amountMinor: 50000, note: "", occurredAt: timestamp, syncState: "PENDING" }, { id: uid(), customerId: "c-meena", type: "CREDIT", amountMinor: 74000, note: "", occurredAt: timestamp, syncState: "PENDING" }]; data.outbox = data.events.map((event) => event.id); await saveStore(data); return data; }
export async function saveStore(data: StoreData) { await AsyncStorage.setItem(KEY, JSON.stringify(data)); }
export function newEvent(customerId: string, type: "CREDIT" | "PAYMENT", amountMinor: number, note: string): LedgerEvent { return { id: uid(), customerId, type, amountMinor, note, occurredAt: now(), syncState: "PENDING" }; }
