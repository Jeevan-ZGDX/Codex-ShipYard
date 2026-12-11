"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { calculateDaySummary, db, DEMO_STORE_ID, endDaySession, formatRupees, getStoreProfile, getTodayDaySession, saveStoreProfile, seedDemoData, startDaySession } from "@/lib/db";
import { archiveCustomer, createCustomer } from "@/lib/repositories/customers";
import { addLedgerEvent, balanceFor } from "@/lib/repositories/ledger";
import { copy } from "@/lib/i18n";
import type { Bill, Customer, DaySession, Language, LedgerEvent, Product } from "@/lib/types";
import { getPendingSyncCount, syncPendingEvents } from "@/lib/sync";
import { searchProducts } from "@/lib/repositories/products";
import { exportLedgerCsv } from "@/lib/export";
import { hashPin, verifyPin } from "@/lib/security";
import { whatsappReminderUrl } from "@/lib/phone";
import { getSession } from "@/lib/session";
import { FirebaseLoginForm } from "@/components/FirebaseLoginForm";
import type { Session } from "@/lib/types";

const dateLabel = (date: string) => new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short" }).format(new Date(date));
const syncLabel = (state: LedgerEvent["syncState"], t: (typeof copy)["ta"]) => state === "SYNCED" ? t.synced : state === "SYNCING" ? t.syncing : state === "NEEDS_REVIEW" ? t.needsReview : t.pending;

export default function Home() {
  const [lang, setLang] = useState<Language>("ta");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [events, setEvents] = useState<LedgerEvent[]>([]);
  const [productResults, setProductResults] = useState<Product[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState<"customer" | "entry" | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [storeName, setStoreName] = useState("My Store");
  const [ownerName, setOwnerName] = useState("Owner");
  const [entryType, setEntryType] = useState<"CREDIT" | "PAYMENT">("CREDIT");
  const [online, setOnline] = useState(true);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [outboxCount, setOutboxCount] = useState(0);
  const [daySession, setDaySession] = useState<DaySession | undefined>(undefined);
  const [bills, setBills] = useState<Bill[]>([]);
  const [storeProducts, setStoreProducts] = useState<Product[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: "success" | "error" | "info" } | null>(null);
  const activeStoreId = authSession?.storeId ?? DEMO_STORE_ID;
  const t = copy[lang];

  const showToast = (message: string, tone: "success" | "error" | "info" = "success") => {
    setToast({ message, tone });
    window.setTimeout(() => setToast((current) => (current?.message === message ? null : current)), 3500);
  };

  const refresh = async (storeIdOverride?: string) => {
    const targetStoreId = storeIdOverride ?? (await getSession())?.storeId ?? DEMO_STORE_ID;
    const profile = await getStoreProfile(targetStoreId);
    if (profile) {
      setStoreName(profile.name);
      setOwnerName(profile.ownerName);
    }
    setCustomers(await db.customers.where("storeId").equals(targetStoreId).toArray());
    const allEvents = await db.ledgerTransactions.orderBy("occurredAt").reverse().toArray();
    setEvents(allEvents.filter((event) => event.storeId === targetStoreId));
    setBills(await db.bills.where("storeId").equals(targetStoreId).toArray());
    setStoreProducts(await db.products.where("storeId").equals(targetStoreId).toArray());
    setDaySession(await getTodayDaySession(targetStoreId));
    setOutboxCount(await getPendingSyncCount(targetStoreId));
  };
  const syncAndRefresh = async (storeIdOverride?: string) => {
    await refresh(storeIdOverride);
    if (navigator.onLine) {
      await syncPendingEvents();
      await refresh(storeIdOverride);
    }
  };
  const retrySync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await syncPendingEvents(true);
      await refresh();
      if (res.skipped) {
        showToast(lang === "ta" ? "ஒத்திசைக்க உள்நுழையவும்" : "Sign in to sync with cloud", "info");
      } else if (res.failed > 0) {
        showToast(res.error || (lang === "ta" ? `${res.failed} பதிவுகள் ஒத்திசைக்க முடியவில்லை` : `${res.failed} item(s) failed to sync`), "error");
      } else if (res.synced > 0 || res.pulled > 0) {
        showToast(
          lang === "ta"
            ? `ஒத்திசைக்கப்பட்டது ✓ (${res.synced} அனுப்பப்பட்டது, ${res.pulled} பெறப்பட்டது)`
            : `Synced ✓ (${res.synced} pushed, ${res.pulled} pulled)`,
          "success",
        );
      } else {
        showToast(lang === "ta" ? "ஏற்கனவே புதுப்பிக்கப்பட்டுள்ளது ✓" : "Already up to date ✓", "success");
      }
    } finally {
      setSyncing(false);
    }
  };
  useEffect(() => {
    const storedLanguage = window.localStorage.getItem("khata-language") as Language | null;
    if (storedLanguage === "ta" || storedLanguage === "en") setLang(storedLanguage);
    void navigator.storage?.persist?.();
    getSession().then((session) => {
      if (session) setAuthSession(session);
      const targetStoreId = session?.storeId ?? DEMO_STORE_ID;
      return seedDemoData().then(async () => {
        const profile = await getStoreProfile(targetStoreId);
        if (profile) { setStoreName(profile.name); setOwnerName(profile.ownerName); setLang(profile.preferredLanguage); setLocked(Boolean(profile.pinHash)); }
        await refresh(targetStoreId);
      }).then(() => syncPendingEvents().then(() => refresh(targetStoreId)));
    });
    const on = () => { setOnline(true); void syncPendingEvents().then(() => refresh()); };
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

  useEffect(() => {
    let active = true;
    if (!query.trim()) { setProductResults([]); return () => { active = false; }; }
    void searchProducts(activeStoreId, query).then((results) => { if (active) setProductResults(results); });
    return () => { active = false; };
  }, [query, activeStoreId]);

  const triggerInstall = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setIsInstalled(true);
      setInstallPrompt(null);
    }
  };

  const activeCustomers = customers.filter((c) => !c.archivedAt);
  const filtered = activeCustomers.filter((c) => `${c.name}${c.phone ?? ""}`.toLowerCase().includes(query.toLowerCase())).sort((a, b) => balanceFor(events, b.id) - balanceFor(events, a.id));
  const selected = activeCustomers.find((c) => c.id === selectedId) ?? activeCustomers[0];
  const selectedEvents = events.filter((e) => e.customerId === selected?.id);
  const outstanding = balanceFor(events);
  const today = new Date().toDateString();
  const collectedToday = events.filter((e) => e.type === "PAYMENT" && new Date(e.occurredAt).toDateString() === today).reduce((sum, e) => sum + e.amountMinor, 0);
  const pendingCount = Math.max(outboxCount, events.filter((e) => e.syncState === "PENDING" || e.syncState === "SYNCING").length);
  const reviewCount = events.filter((e) => e.syncState === "NEEDS_REVIEW").length;
  const daySummary = daySession ? calculateDaySummary({ session: daySession, events, bills, products: storeProducts }) : null;
  const timeLabel = (iso: string) => new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

  const switchLanguage = () => { const next = lang === "ta" ? "en" : "ta"; setLang(next); window.localStorage.setItem("khata-language", next); };
  return <main className="app-shell">
    <header className="topbar"><div className="content" style={{ paddingBottom: 22, paddingTop: 18 }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><div><div style={{ fontSize: 12, opacity: .72, letterSpacing: 1 }}>KADAI கணக்கு</div><h1 style={{ margin: "7px 0 0", fontSize: 23 }}>{lang === "ta" ? `வணக்கம், ${ownerName}` : `Vanakkam, ${ownerName}`}</h1></div><div style={{ display: "flex", gap: 8 }}><Link className="touch header-link" href="/inventory">{lang === "ta" ? "சரக்கு / பில்" : "Inventory / Bill"}</Link><button className="touch header-link" onClick={() => setShowSettings(true)}>{lang === "ta" ? "அமைப்புகள்" : "Settings"}</button><button className="touch" onClick={switchLanguage} style={{ border: "1px solid rgba(255,255,255,.3)", borderRadius: 22, padding: "0 15px", background: "transparent", color: "white" }} aria-label="Switch language">{lang === "ta" ? "EN" : "தமிழ்"}</button></div></div><p style={{ margin: "12px 0 0", opacity: .78 }}>{t.subtitle} · {storeName}</p><FirebaseLoginForm session={authSession} onAuthenticated={(session) => { setAuthSession(session); window.location.reload(); }} /><div className="global-search-wrap"><input className="touch global-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} aria-label={t.search} /><span className="search-icon" aria-hidden="true">⌕</span>{query.trim() && <div className="global-search-results"><strong>{lang === "ta" ? "தேடல் முடிவுகள்" : "Search results"}</strong>{filtered.length === 0 && productResults.length === 0 && <div className="search-empty">{lang === "ta" ? "முடிவுகள் இல்லை" : "No results"}</div>}{filtered.slice(0, 4).map((customer) => <button key={customer.id} className="search-result" onClick={() => { setSelectedId(customer.id); setQuery(""); }}><span>👤 {customer.name}</span><small>{lang === "ta" ? "வாடிக்கையாளர்" : "Customer"}</small></button>)}{productResults.slice(0, 4).map((product) => <div key={product.id} className="search-result product-result"><span>📦 {product.tamilName || product.name}</span><small>{product.name} · {product.category}</small></div>)}</div>}</div></div></header>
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
      <div className="card" style={{ padding: 20, background: "var(--forest)", color: "white", marginBottom: 14 }}><div style={{ color: "#b8d0c4", fontSize: 14 }}>{t.outstanding}</div><div style={{ fontSize: 36, fontWeight: 700, margin: "5px 0 16px" }}>{formatRupees(outstanding)}</div><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", borderTop: "1px solid rgba(255,255,255,.18)", paddingTop: 13 }}><div><div style={{ color: "#b8d0c4", fontSize: 13 }}>{t.collected}</div><strong>{formatRupees(collectedToday)}</strong></div><div><div style={{ color: "#b8d0c4", fontSize: 13 }}>{t.customers}</div><strong>{activeCustomers.length}</strong></div></div></div>
      <div className="card" style={{ padding: 16, marginBottom: 14, display: "grid", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <strong>{t.dayRegister}</strong>
            <div style={{ color: "var(--muted)", fontSize: 13, marginTop: 3 }}>
              {daySession?.status === "OPEN"
                ? `${lang === "ta" ? "தொடங்கிய நேரம்" : "Started at"} ${timeLabel(daySession.startedAt)}`
                : daySession?.status === "CLOSED" && daySession.endedAt
                  ? `${timeLabel(daySession.startedAt)} – ${timeLabel(daySession.endedAt)}`
                  : (lang === "ta" ? "இன்றைய கணக்கைத் தொடங்கவும்" : "Tap Start Day to begin tracking today")}
            </div>
          </div>
          {daySession?.status === "OPEN" ? (
            <button
              className="touch"
              onClick={async () => {
                await endDaySession(daySession.id);
                await refresh();
              }}
              style={{ border: 0, background: "#a45139", color: "white", borderRadius: 10, padding: "0 16px", fontWeight: 700 }}
            >
              {t.endDay}
            </button>
          ) : (
            <button
              className="touch"
              onClick={async () => {
                await startDaySession(activeStoreId);
                await refresh();
              }}
              style={{ border: 0, background: "var(--emerald)", color: "white", borderRadius: 10, padding: "0 16px", fontWeight: 700 }}
            >
              ▶ {t.startDay}
            </button>
          )}
        </div>
        {daySummary && (
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 12,
              background: daySummary.outcome === "LOSS" ? "#fdecea" : "#eef6f3",
              border: `1px solid ${daySummary.outcome === "LOSS" ? "#e58f85" : "#cfe4da"}`,
              display: "grid",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ color: daySummary.outcome === "LOSS" ? "#b42318" : "var(--forest)", fontSize: 16 }}>
                {daySummary.outcome === "PROFIT" ? `▲ ${t.profit}` : daySummary.outcome === "LOSS" ? `▼ ${t.loss}` : t.breakEven}
              </strong>
              <strong style={{ color: daySummary.outcome === "LOSS" ? "#b42318" : "var(--forest)", fontSize: 20 }}>
                {daySummary.resultMinor < 0 ? "−" : daySummary.resultMinor > 0 ? "+" : ""}
                {formatRupees(Math.abs(daySummary.resultMinor))}
              </strong>
            </div>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, color: "var(--muted)" }}>
              {daySummary.billCount > 0 ? (
                <>
                  <span>{lang === "ta" ? "விற்பனை" : "Sales"}: {formatRupees(daySummary.salesRevenueMinor)}</span>
                  <span>{lang === "ta" ? "அடக்க விலை" : "Cost"}: {formatRupees(daySummary.salesCostMinor)}</span>
                </>
              ) : (
                <>
                  <span>{t.collected}: {formatRupees(daySummary.collectedMinor)}</span>
                  <span>{t.credit}: {formatRupees(daySummary.creditGivenMinor)}</span>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="card" style={{ padding: 16, marginBottom: 22, display: "flex", justifyContent: "space-between", alignItems: "center" }}><div><strong>{online ? "● " + t.online : "○ " + t.offline}</strong><div style={{ color: reviewCount ? "#a45139" : "var(--muted)", fontSize: 13, marginTop: 3 }}>{reviewCount ? `${reviewCount} ${t.needsReview}` : pendingCount ? `${pendingCount} ${t.pending}` : t.synced}</div></div><button className="touch" disabled={syncing} onClick={retrySync} style={{ border: "1px solid var(--line)", background: "white", borderRadius: 10, padding: "0 14px", opacity: syncing ? 0.6 : 1 }}>{syncing ? t.syncing : t.retry}</button></div>
      <section><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}><h2 style={{ fontSize: 20, margin: 0 }}>{t.customersTitle}</h2><button className="touch" onClick={() => setModal("customer")} style={{ border: 0, borderRadius: 12, background: "var(--emerald)", color: "white", padding: "0 14px" }}>＋ {t.addCustomer}</button></div><div style={{ display: "grid", gap: 9 }}>{filtered.length ? filtered.map((customer) => { const balance = balanceFor(events, customer.id); return <button key={customer.id} onClick={() => setSelectedId(customer.id)} className="card touch" style={{ textAlign: "left", border: customer.id === selected?.id ? "2px solid var(--emerald)" : "1px solid var(--line)", padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", background: "white" }}><span><strong>{customer.name}</strong><span style={{ display: "block", color: "var(--muted)", fontSize: 13, marginTop: 3 }}>{customer.phone}</span></span><strong style={{ color: balance > 0 ? "var(--forest)" : "var(--muted)" }}>{formatRupees(balance)}</strong></button>; }) : <div className="card" style={{ padding: 20, color: "var(--muted)", textAlign: "center" }}>{lang === "ta" ? "வாடிக்கையாளர்கள் இன்னும் இல்லை. தொடங்க 'வாடிக்கையாளரைச் சேர்க்க' என்பதைத் தட்டவும்." : "No customers yet. Tap 'Add customer' to get started."}</div>}</div></section>
      {selected && <section style={{ marginTop: 26 }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}><div><h2 style={{ fontSize: 20, margin: 0 }}>{selected.name}</h2><div style={{ color: "var(--muted)", fontSize: 13, marginTop: 4 }}>{t.ledger} · {formatRupees(balanceFor(events, selected.id))}</div></div><div style={{ display: "flex", gap: 8 }}><a className="touch secondary-action" href={selected.phone ? whatsappReminderUrl(selected.phone, selected.name, balanceFor(events, selected.id), lang === "ta") : undefined} target="_blank" rel="noreferrer" aria-label={lang === "ta" ? "வாட்ஸ்அப் நினைவூட்டல்" : "WhatsApp reminder"}>☏</a><button className="touch secondary-action" onClick={async () => { await archiveCustomer(selected.id); await syncAndRefresh(); }} aria-label={lang === "ta" ? "வாடிக்கையாளரை காப்பகப்படுத்து" : "Archive customer"}>⌁</button><button className="touch" onClick={() => setModal("entry")} style={{ border: 0, borderRadius: 12, background: "var(--peach)", color: "var(--forest)", padding: "0 14px", fontWeight: 700 }}>＋ {lang === "ta" ? "பதிவு" : "Entry"}</button></div></div><div className="card" style={{ overflow: "hidden" }}>{selectedEvents.length ? selectedEvents.map((event) => <div key={event.id} style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}><div><strong>{event.type === "CREDIT" ? t.credit : t.payment}</strong><div style={{ color: "var(--muted)", fontSize: 13, marginTop: 3 }}>{dateLabel(event.occurredAt)} · {event.note || "—"}</div></div><div style={{ textAlign: "right" }}><strong style={{ color: event.type === "CREDIT" ? "var(--forest)" : "#a45139" }}>{event.type === "CREDIT" ? "+" : "−"}{formatRupees(event.amountMinor)}</strong><div style={{ color: event.syncState === "NEEDS_REVIEW" ? "#a45139" : "var(--muted)", fontSize: 11, marginTop: 3 }}>{syncLabel(event.syncState, t)}</div></div></div>) : <div style={{ padding: 24, color: "var(--muted)" }}>No entries yet.</div>}</div></section>}
      {events.length > 0 && <section style={{ marginTop: 26 }}><h2 style={{ fontSize: 20, margin: "0 0 12px" }}>{t.recent}</h2><div className="card" style={{ overflow: "hidden" }}>{events.slice(0, 5).map((event) => { const cust = customers.find((c) => c.id === event.customerId); return <div key={`recent-${event.id}`} style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center" }}><div><strong>{cust?.name ?? "—"} · {event.type === "CREDIT" ? t.credit : t.payment}</strong><div style={{ color: "var(--muted)", fontSize: 12, marginTop: 2 }}>{dateLabel(event.occurredAt)}{event.note ? ` · ${event.note}` : ""}</div></div><div style={{ textAlign: "right" }}><strong style={{ color: event.type === "CREDIT" ? "var(--forest)" : "#a45139" }}>{event.type === "CREDIT" ? "+" : "−"}{formatRupees(event.amountMinor)}</strong><div style={{ color: event.syncState === "NEEDS_REVIEW" ? "#a45139" : "var(--muted)", fontSize: 11, marginTop: 2 }}>{syncLabel(event.syncState, t)}</div></div></div>; })}</div></section>}
    </div>
    {modal === "customer" && <CustomerModal lang={lang} onClose={() => setModal(null)} onSaved={async () => { setModal(null); await syncAndRefresh(); }} />}
    {modal === "entry" && selected && <EntryModal lang={lang} customer={selected} type={entryType} setType={setEntryType} onClose={() => setModal(null)} onSaved={async () => { setModal(null); await syncAndRefresh(); }} />}
    {showSetup && <SetupModal lang={lang} name={storeName} owner={ownerName} onClose={() => setShowSetup(false)} onSaved={async (name, owner, preferredLanguage, nextPin) => { const pinHash = nextPin ? await hashPin(nextPin) : (await getStoreProfile())?.pinHash; await saveStoreProfile({ name, ownerName: owner, preferredLanguage, pinHash }); setStoreName(name); setOwnerName(owner); setLang(preferredLanguage); window.localStorage.setItem("khata-language", preferredLanguage); setShowSetup(false); await syncAndRefresh(); }} />}
    {showSettings && <SettingsModal lang={lang} onClose={() => setShowSettings(false)} onExport={exportLedgerCsv} onReset={async () => { await db.delete(); window.location.reload(); }} />}
    {locked && <PinLock lang={lang} value={pin} error={pinError} onChange={setPin} onUnlock={async () => { const profile = await getStoreProfile(); if (profile?.pinHash && await verifyPin(pin, profile.pinHash)) { setLocked(false); setPin(""); setPinError(false); } else setPinError(true); }} />}
    {toast && <div role="status" aria-live="polite" className={`toast-banner toast-${toast.tone}`}>{toast.message}</div>}
  </main>;
}

function CustomerModal({ lang, onClose, onSaved }: { lang: Language; onClose: () => void; onSaved: () => Promise<void> }) { const t = copy[lang]; const [name, setName] = useState(""); const [phone, setPhone] = useState(""); return <Modal title={t.addCustomer} onClose={onClose}><label>{t.name}<input autoFocus className="touch" value={name} onChange={(e) => setName(e.target.value)} /></label><label>{t.phone}<input className="touch" value={phone} onChange={(e) => setPhone(e.target.value)} /></label><button className="touch" disabled={!name.trim()} onClick={async () => { await createCustomer({ name: name.trim(), phone }); await onSaved(); }} style={{ border: 0, borderRadius: 10, background: "var(--forest)", color: "white" }}>{t.save}</button></Modal>; }
function SetupModal({ lang, name, owner, onClose, onSaved }: { lang: Language; name: string; owner: string; onClose: () => void; onSaved: (name: string, owner: string, language: Language, pin?: string) => Promise<void> }) { const t = copy[lang]; const [nextName, setNextName] = useState(name); const [nextOwner, setNextOwner] = useState(owner); const [nextLanguage, setNextLanguage] = useState(lang); const [nextPin, setNextPin] = useState(""); return <Modal title={t.setup} onClose={onClose}><label>{lang === "ta" ? "கடை பெயர்" : "Shop name"}<input autoFocus className="touch" value={nextName} onChange={(e) => setNextName(e.target.value)} /></label><label>{lang === "ta" ? "உரிமையாளர் பெயர்" : "Owner name"}<input className="touch" value={nextOwner} onChange={(e) => setNextOwner(e.target.value)} /></label><label>{lang === "ta" ? "மொழி" : "Language"}<select className="touch" value={nextLanguage} onChange={(e) => setNextLanguage(e.target.value as Language)}><option value="ta">தமிழ்</option><option value="en">English</option></select></label><label>{lang === "ta" ? "PIN (விருப்பம்)" : "PIN (optional)"}<input className="touch" inputMode="numeric" type="password" minLength={4} maxLength={8} value={nextPin} onChange={(e) => setNextPin(e.target.value.replace(/\D/g, ""))} placeholder="4–8 digits" /></label><button className="touch" disabled={!nextName.trim() || !nextOwner.trim() || (nextPin.length > 0 && nextPin.length < 4)} onClick={() => onSaved(nextName.trim(), nextOwner.trim(), nextLanguage, nextPin || undefined)} style={{ border: 0, borderRadius: 10, background: "var(--forest)", color: "white" }}>{t.save}</button></Modal>; }
function EntryModal({ lang, customer, type, setType, onClose, onSaved }: { lang: Language; customer: Customer; type: "CREDIT" | "PAYMENT"; setType: (type: "CREDIT" | "PAYMENT") => void; onClose: () => void; onSaved: () => Promise<void> }) { const t = copy[lang]; const [amount, setAmount] = useState(""); const [note, setNote] = useState(""); return <Modal title={`${customer.name} · ${t.ledger}`} onClose={onClose}><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}><button className="touch" onClick={() => setType("CREDIT")} style={{ border: type === "CREDIT" ? "2px solid var(--emerald)" : "1px solid var(--line)", borderRadius: 10, background: "white" }}>{t.credit}</button><button className="touch" onClick={() => setType("PAYMENT")} style={{ border: type === "PAYMENT" ? "2px solid #a45139" : "1px solid var(--line)", borderRadius: 10, background: "white" }}>{t.payment}</button></div><label>{t.amount} (₹)<input autoFocus inputMode="decimal" className="touch" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0" /></label><label>{t.note}<input className="touch" value={note} onChange={(e) => setNote(e.target.value)} /></label><button className="touch" disabled={!amount || Number(amount) <= 0} onClick={async () => { await addLedgerEvent({ customerId: customer.id, type, amountMinor: Math.round(Number(amount) * 100), note, occurredAt: new Date().toISOString() }); await onSaved(); }} style={{ border: 0, borderRadius: 10, background: "var(--forest)", color: "white" }}>{t.save} · {t.pending}</button></Modal>; }
function SettingsModal({ lang, onClose, onExport, onReset }: { lang: Language; onClose: () => void; onExport: () => Promise<void>; onReset: () => Promise<void> }) { const [confirm, setConfirm] = useState(false); return <Modal title={lang === "ta" ? "அமைப்புகள்" : "Settings"} onClose={onClose}><button className="touch" onClick={() => void onExport()}>{lang === "ta" ? "CSV ஏற்றுமதி" : "Export CSV"}</button><p style={{ color: "var(--muted)", fontSize: 13 }}>{lang === "ta" ? "தனியுரிமை: உங்கள் தரவு முதலில் இந்த சாதனத்தில் சேமிக்கப்படுகிறது. ஒத்திசைவுக்கு முன் இணையம் தேவையில்லை." : "Privacy: your data is saved on this device first. Internet is not required before local ledger writes."}</p>{confirm ? <div><p>{lang === "ta" ? "அனைத்து உள்ளூர் தரவையும் அழிக்கவா?" : "Delete all local data?"}</p><button className="touch" onClick={() => void onReset()}>{lang === "ta" ? "உறுதி செய்" : "Confirm reset"}</button></div> : <button className="touch secondary-action" onClick={() => setConfirm(true)}>{lang === "ta" ? "உள்ளூர் தரவை மீட்டமை" : "Reset local data"}</button>}</Modal>; }
function PinLock({ lang, value, error, onChange, onUnlock }: { lang: Language; value: string; error: boolean; onChange: (value: string) => void; onUnlock: () => Promise<void> }) { return <div className="pin-lock"><div className="card pin-card"><h2>{lang === "ta" ? "கணக்கைத் திறக்க PIN உள்ளிடவும்" : "Enter PIN to unlock"}</h2><input autoFocus className="touch" inputMode="numeric" type="password" maxLength={8} placeholder="••••" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") void onUnlock(); }} /><button className="touch pin-unlock-btn" onClick={() => void onUnlock()}>{lang === "ta" ? "திறக்க" : "Unlock"}</button>{error && <small style={{ color: "#a45139", textAlign: "center" }}>{lang === "ta" ? "தவறான PIN" : "Incorrect PIN"}</small>}</div></div>; }
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) { return <div style={{ position: "fixed", inset: 0, background: "rgba(18,63,50,.35)", display: "grid", placeItems: "end center", zIndex: 10 }} onClick={onClose}><div onClick={(e) => e.stopPropagation()} className="card" style={{ width: "min(100%, 520px)", padding: 20, borderRadius: "22px 22px 0 0", display: "grid", gap: 14 }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><h2 style={{ margin: 0, fontSize: 20 }}>{title}</h2><button onClick={onClose} className="touch" style={{ border: 0, background: "transparent", fontSize: 24 }} aria-label="Close">×</button></div>{children}</div></div>; }
