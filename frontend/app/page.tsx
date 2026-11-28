"use client";

import { useEffect, useState } from "react";
import { addLedgerEvent, archiveCustomer, balanceFor, db, DEMO_RAVI_ID, DEMO_STORE_ID, formatRupees, getStoreProfile, saveStoreProfile, seedDemoData } from "@/lib/db";
import { copy } from "@/lib/i18n";
import type { Customer, Language, LedgerEvent } from "@/lib/types";
import { syncPendingEvents } from "@/lib/sync";

const dateLabel = (date: string) => new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short" }).format(new Date(date));

export default function Home() {
  const [lang, setLang] = useState<Language>("ta");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [events, setEvents] = useState<LedgerEvent[]>([]);
  const [selectedId, setSelectedId] = useState(DEMO_RAVI_ID);
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState<"customer" | "entry" | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [storeName, setStoreName] = useState("Sri Lakshmi Stores");
  const [ownerName, setOwnerName] = useState("ரவி");
  const [entryType, setEntryType] = useState<"CREDIT" | "PAYMENT">("CREDIT");
  const [online, setOnline] = useState(true);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const t = copy[lang];

  const refresh = async () => { setCustomers(await db.customers.where("storeId").equals(DEMO_STORE_ID).toArray()); setEvents(await db.ledgerTransactions.orderBy("occurredAt").reverse().toArray()); };
  const retrySync = async () => { await syncPendingEvents(); await refresh(); };
  useEffect(() => {
    const storedLanguage = window.localStorage.getItem("khata-language") as Language | null;
    if (storedLanguage === "ta" || storedLanguage === "en") setLang(storedLanguage);
    seedDemoData().then(async () => { const profile = await getStoreProfile(); if (profile) { setStoreName(profile.name); setOwnerName(profile.ownerName); setLang(profile.preferredLanguage); } await refresh(); }).then(() => syncPendingEvents().then(refresh));
    const on = () => { setOnline(true); void syncPendingEvents().then(refresh); };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    setOnline(navigator.onLine);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    });

    if (window.matchMedia("(display-mode: standalone)").matches) {
      setIsInstalled(true);
    }

    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
    };
  }, []);

  const triggerInstall = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setIsInstalled(true);
      setInstallPrompt(null);
    }
  };

  const filtered = customers.filter((c) => !c.archivedAt && `${c.name}${c.phone ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  const selected = customers.find((c) => c.id === selectedId) ?? customers[0];
  const selectedEvents = events.filter((e) => e.customerId === selected?.id);
  const outstanding = balanceFor(events);
  const today = new Date().toDateString();
  const collectedToday = events.filter((e) => e.type === "PAYMENT" && new Date(e.occurredAt).toDateString() === today).reduce((sum, e) => sum + e.amountMinor, 0);
  const pendingCount = events.filter((e) => e.syncState !== "SYNCED").length;

  const switchLanguage = () => { const next = lang === "ta" ? "en" : "ta"; setLang(next); window.localStorage.setItem("khata-language", next); };
  return <main className="app-shell">
    <header className="topbar"><div className="content" style={{ paddingBottom: 22, paddingTop: 18 }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><div><div style={{ fontSize: 12, opacity: .72, letterSpacing: 1 }}>KADAI கணக்கு</div><h1 style={{ margin: "7px 0 0", fontSize: 23 }}>{lang === "ta" ? `வணக்கம், ${ownerName}` : `Vanakkam, ${ownerName}`}</h1></div><div style={{ display: "flex", gap: 8 }}><a href="/inventory" className="touch header-link">Inventory</a><button className="touch" onClick={switchLanguage} style={{ border: "1px solid rgba(255,255,255,.3)", borderRadius: 22, padding: "0 15px", background: "transparent", color: "white" }} aria-label="Switch language">{lang === "ta" ? "EN" : "தமிழ்"}</button></div></div><p style={{ margin: "12px 0 0", opacity: .78 }}>{t.subtitle} · {storeName}</p></div></header>
    <div className="content fade-in">
      {installPrompt && (
        <div className="card" style={{ padding: "14px 18px", marginBottom: 18, background: "#eef6f3", border: "1px solid var(--emerald)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 24 }}>📲</span>
            <div>
              <strong>{t.installApp}</strong>
              <div style={{ fontSize: 13, color: "var(--muted)" }}>{t.mobileGuide}</div>
            </div>
          </div>
          <button className="touch" onClick={triggerInstall} style={{ border: 0, background: "var(--emerald)", color: "white", borderRadius: 10, padding: "0 16px", fontWeight: 600 }}>
            {lang === "ta" ? "நிறுவ" : "Install"}
          </button>
        </div>
      )}
      <div className="card" style={{ padding: 18, marginBottom: 18, background: "#fffaf3" }}><div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}><div style={{ fontSize: 25 }}>✦</div><div style={{ flex: 1 }}><strong>{t.setup}</strong><p style={{ color: "var(--muted)", margin: "5px 0 0", fontSize: 14 }}>{t.setupHint}</p></div><button className="touch" onClick={() => setShowSetup(true)} style={{ border: 0, background: "var(--forest)", color: "white", borderRadius: 10, padding: "0 15px" }}>{lang === "ta" ? "அமைக்க" : "Set up"}</button></div></div>
      <div className="card" style={{ padding: 20, background: "var(--forest)", color: "white", marginBottom: 14 }}><div style={{ color: "#b8d0c4", fontSize: 14 }}>{t.outstanding}</div><div style={{ fontSize: 36, fontWeight: 700, margin: "5px 0 16px" }}>{formatRupees(outstanding)}</div><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", borderTop: "1px solid rgba(255,255,255,.18)", paddingTop: 13 }}><div><div style={{ color: "#b8d0c4", fontSize: 13 }}>{t.collected}</div><strong>{formatRupees(collectedToday)}</strong></div><div><div style={{ color: "#b8d0c4", fontSize: 13 }}>{t.customers}</div><strong>{customers.length}</strong></div></div></div>
      <div className="card" style={{ padding: 16, marginBottom: 22, display: "flex", justifyContent: "space-between", alignItems: "center" }}><div><strong>{online ? "● " + t.online : "○ " + t.offline}</strong><div style={{ color: "var(--muted)", fontSize: 13, marginTop: 3 }}>{pendingCount ? `${pendingCount} ${t.pending}` : t.synced}</div></div><button className="touch" onClick={retrySync} style={{ border: "1px solid var(--line)", background: "white", borderRadius: 10, padding: "0 14px" }}>{t.retry}</button></div>
      <section><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}><h2 style={{ fontSize: 20, margin: 0 }}>{t.customersTitle}</h2><button className="touch" onClick={() => setModal("customer")} style={{ border: 0, borderRadius: 12, background: "var(--emerald)", color: "white", padding: "0 14px" }}>＋ {t.addCustomer}</button></div><input className="touch" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} style={{ width: "100%", border: "1px solid var(--line)", borderRadius: 12, padding: "0 14px", background: "white", marginBottom: 12 }} /><div style={{ display: "grid", gap: 9 }}>{filtered.map((customer) => { const balance = balanceFor(events, customer.id); return <button key={customer.id} onClick={() => setSelectedId(customer.id)} className="card touch" style={{ textAlign: "left", border: customer.id === selected?.id ? "2px solid var(--emerald)" : "1px solid var(--line)", padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", background: "white" }}><span><strong>{customer.name}</strong><span style={{ display: "block", color: "var(--muted)", fontSize: 13, marginTop: 3 }}>{customer.phone}</span></span><strong style={{ color: balance > 0 ? "var(--forest)" : "var(--muted)" }}>{formatRupees(balance)}</strong></button>; })}</div></section>
      {selected && <section style={{ marginTop: 26 }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}><div><h2 style={{ fontSize: 20, margin: 0 }}>{selected.name}</h2><div style={{ color: "var(--muted)", fontSize: 13, marginTop: 4 }}>{t.ledger} · {formatRupees(balanceFor(events, selected.id))}</div></div><div style={{ display: "flex", gap: 8 }}><button className="touch secondary-action" onClick={async () => { await archiveCustomer(selected.id); await refresh(); }} aria-label={lang === "ta" ? "வாடிக்கையாளரை காப்பகப்படுத்து" : "Archive customer"}>⌁</button><button className="touch" onClick={() => setModal("entry")} style={{ border: 0, borderRadius: 12, background: "var(--peach)", color: "var(--forest)", padding: "0 14px", fontWeight: 700 }}>＋ {lang === "ta" ? "பதிவு" : "Entry"}</button></div></div><div className="card" style={{ overflow: "hidden" }}>{selectedEvents.length ? selectedEvents.map((event) => <div key={event.id} style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}><div><strong>{event.type === "CREDIT" ? t.credit : t.payment}</strong><div style={{ color: "var(--muted)", fontSize: 13, marginTop: 3 }}>{dateLabel(event.occurredAt)} · {event.note || "—"}</div></div><div style={{ textAlign: "right" }}><strong style={{ color: event.type === "CREDIT" ? "var(--forest)" : "#a45139" }}>{event.type === "CREDIT" ? "+" : "−"}{formatRupees(event.amountMinor)}</strong><div style={{ color: "var(--muted)", fontSize: 11, marginTop: 3 }}>{event.syncState === "SYNCED" ? t.synced : t.pending}</div></div></div>) : <div style={{ padding: 24, color: "var(--muted)" }}>No entries yet.</div>}</div></section>}
    </div>
    {modal === "customer" && <CustomerModal lang={lang} onClose={() => setModal(null)} onSaved={async () => { setModal(null); await refresh(); }} />}
    {modal === "entry" && selected && <EntryModal lang={lang} customer={selected} type={entryType} setType={setEntryType} onClose={() => setModal(null)} onSaved={async () => { setModal(null); await refresh(); }} />}
    {showSetup && <SetupModal lang={lang} name={storeName} owner={ownerName} onClose={() => setShowSetup(false)} onSaved={async (name, owner, preferredLanguage) => { await saveStoreProfile({ name, ownerName: owner, preferredLanguage }); setStoreName(name); setOwnerName(owner); setLang(preferredLanguage); window.localStorage.setItem("khata-language", preferredLanguage); setShowSetup(false); }} />}
  </main>;
}

function CustomerModal({ lang, onClose, onSaved }: { lang: Language; onClose: () => void; onSaved: () => Promise<void> }) { const t = copy[lang]; const [name, setName] = useState(""); const [phone, setPhone] = useState(""); return <Modal title={t.addCustomer} onClose={onClose}><label>{t.name}<input autoFocus className="touch" value={name} onChange={(e) => setName(e.target.value)} /></label><label>{t.phone}<input className="touch" value={phone} onChange={(e) => setPhone(e.target.value)} /></label><button className="touch" disabled={!name.trim()} onClick={async () => { await db.customers.add({ id: crypto.randomUUID(), storeId: DEMO_STORE_ID, name: name.trim(), phone, createdAt: new Date().toISOString() }); await onSaved(); }} style={{ border: 0, borderRadius: 10, background: "var(--forest)", color: "white" }}>{t.save}</button></Modal>; }
function SetupModal({ lang, name, owner, onClose, onSaved }: { lang: Language; name: string; owner: string; onClose: () => void; onSaved: (name: string, owner: string, language: Language) => Promise<void> }) { const t = copy[lang]; const [nextName, setNextName] = useState(name); const [nextOwner, setNextOwner] = useState(owner); const [nextLanguage, setNextLanguage] = useState(lang); return <Modal title={t.setup} onClose={onClose}><label>{lang === "ta" ? "கடை பெயர்" : "Shop name"}<input autoFocus className="touch" value={nextName} onChange={(e) => setNextName(e.target.value)} /></label><label>{lang === "ta" ? "உரிமையாளர் பெயர்" : "Owner name"}<input className="touch" value={nextOwner} onChange={(e) => setNextOwner(e.target.value)} /></label><label>{lang === "ta" ? "மொழி" : "Language"}<select className="touch" value={nextLanguage} onChange={(e) => setNextLanguage(e.target.value as Language)}><option value="ta">தமிழ்</option><option value="en">English</option></select></label><button className="touch" disabled={!nextName.trim() || !nextOwner.trim()} onClick={() => onSaved(nextName.trim(), nextOwner.trim(), nextLanguage)} style={{ border: 0, borderRadius: 10, background: "var(--forest)", color: "white" }}>{t.save}</button></Modal>; }
function EntryModal({ lang, customer, type, setType, onClose, onSaved }: { lang: Language; customer: Customer; type: "CREDIT" | "PAYMENT"; setType: (type: "CREDIT" | "PAYMENT") => void; onClose: () => void; onSaved: () => Promise<void> }) { const t = copy[lang]; const [amount, setAmount] = useState(""); const [note, setNote] = useState(""); return <Modal title={`${customer.name} · ${t.ledger}`} onClose={onClose}><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}><button className="touch" onClick={() => setType("CREDIT")} style={{ border: type === "CREDIT" ? "2px solid var(--emerald)" : "1px solid var(--line)", borderRadius: 10, background: "white" }}>{t.credit}</button><button className="touch" onClick={() => setType("PAYMENT")} style={{ border: type === "PAYMENT" ? "2px solid #a45139" : "1px solid var(--line)", borderRadius: 10, background: "white" }}>{t.payment}</button></div><label>{t.amount} (₹)<input autoFocus inputMode="decimal" className="touch" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0" /></label><label>{t.note}<input className="touch" value={note} onChange={(e) => setNote(e.target.value)} /></label><button className="touch" disabled={!amount || Number(amount) <= 0} onClick={async () => { await addLedgerEvent({ customerId: customer.id, type, amountMinor: Math.round(Number(amount) * 100), note, occurredAt: new Date().toISOString() }); await onSaved(); }} style={{ border: 0, borderRadius: 10, background: "var(--forest)", color: "white" }}>{t.save} · {t.pending}</button></Modal>; }
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) { return <div style={{ position: "fixed", inset: 0, background: "rgba(18,63,50,.35)", display: "grid", placeItems: "end center", zIndex: 10 }} onClick={onClose}><div onClick={(e) => e.stopPropagation()} className="card" style={{ width: "min(100%, 520px)", padding: 20, borderRadius: "22px 22px 0 0", display: "grid", gap: 14 }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><h2 style={{ margin: 0, fontSize: 20 }}>{title}</h2><button onClick={onClose} className="touch" style={{ border: 0, background: "transparent", fontSize: 24 }} aria-label="Close">×</button></div>{children}</div></div>; }
