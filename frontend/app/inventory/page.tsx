"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { addStockMovement, archiveProduct, createBill, createProduct, db, DEMO_STORE_ID, formatRupees, seedDemoData, stockFor } from "@/lib/db";
import { getSession } from "@/lib/session";
import { getPendingSyncCount, syncPendingEvents } from "@/lib/sync";
import type { BillLine, Product, ProductUnit, StockMovement } from "@/lib/types";

const money = (value: string) => Math.round(Number(value || 0) * 100);

export default function InventoryPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [cart, setCart] = useState<BillLine[]>([]);
  const [query, setQuery] = useState("");
  const [showProduct, setShowProduct] = useState(false);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [notice, setNotice] = useState("Saved on this device first");

  const refresh = async () => {
    const storeId = (await getSession())?.storeId ?? DEMO_STORE_ID;
    setProducts(await db.products.where("storeId").equals(storeId).toArray());
    setMovements(await db.stockMovements.where("storeId").equals(storeId).toArray());
    setPending(await getPendingSyncCount(storeId));
  };
  const syncAndRefresh = async () => {
    await refresh();
    if (navigator.onLine) {
      await syncPendingEvents();
      await refresh();
    }
  };
  useEffect(() => {
    void seedDemoData().then(refresh).then(async () => { await syncPendingEvents(); await refresh(); });
    const on = () => { setOnline(true); void syncPendingEvents().then(refresh); };
    const off = () => setOnline(false);
    setOnline(navigator.onLine);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  const visible = products.filter((product) => !product.archivedAt && `${product.name} ${product.tamilName ?? ""} ${product.category}`.toLowerCase().includes(query.toLowerCase()));
  const inventoryValue = visible.reduce((total, product) => total + stockFor(movements, product.id) * product.costPriceMinor, 0);
  const lowStock = visible.filter((product) => stockFor(movements, product.id) <= product.stockThreshold).length;
  const billTotal = cart.reduce((sum, line) => sum + line.totalMinor, 0);

  const addToBill = (product: Product) => {
    setCart((current) => {
      const existing = current.find((line) => line.productId === product.id);
      if (existing) return current.map((line) => line.productId === product.id ? { ...line, quantity: line.quantity + 1, totalMinor: (line.quantity + 1) * line.unitPriceMinor } : line);
      return [...current, { productId: product.id, name: product.tamilName || product.name, quantity: 1, unit: product.unit, unitPriceMinor: product.sellingPriceMinor, totalMinor: product.sellingPriceMinor }];
    });
    setNotice("Item added to bill locally");
  };

  const completeBill = async () => {
    if (!cart.length) return;
    await createBill(cart);
    setCart([]);
    setNotice(online ? "Bill saved locally · syncing now" : "Bill saved offline · will sync when online");
    await refresh();
    if (online) await syncPendingEvents().then(refresh);
  };

  return <main className="app-shell"><header className="topbar"><div className="content inventory-header"><div><Link href="/" className="back-link">← கணக்கு / Ledger</Link><h1>Inventory & Billing / சரக்கு மற்றும் பில்</h1><p>Add items to a bill. Every change is saved locally before sync.</p></div><button className="touch primary-button" onClick={() => setShowProduct(true)}>＋ Add product</button></div></header><div className="content fade-in">
    <div className="offline-banner"><span className="status-dot" style={{ background: online ? "var(--emerald)" : "#a45139" }} /> {online ? "Online" : "Offline"} · {notice}<span className="pending-pill">{pending} pending</span></div>
    <section className="inventory-metrics"><Metric label="Products" value={String(visible.length)} detail={`${lowStock} low stock`} /><Metric label="Inventory value" value={formatRupees(inventoryValue)} detail="at cost price" /><Metric label="Current bill" value={formatRupees(billTotal)} detail={`${cart.reduce((sum, line) => sum + line.quantity, 0)} items`} tone={cart.length ? "warning" : "normal"} /></section>
    <section className="quick-panel"><div><strong>Current bill / இன்றைய பில்</strong><p>Tap Add on any product. The bill and stock-out movements are queued offline.</p></div>{cart.length ? <button className="touch primary-button" onClick={() => void completeBill()}>Save bill · {formatRupees(billTotal)}</button> : <span style={{ color: "var(--muted)", fontSize: 13 }}>No items yet</span>}</section>
    {cart.length > 0 && <section className="card" style={{ padding: 14, marginBottom: 24 }}><div className="section-heading"><div><h2>Bill items</h2><p>Adjust quantity before saving.</p></div><button className="touch secondary-action" onClick={() => setCart([])}>Clear</button></div>{cart.map((line) => <div key={line.productId} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "10px 0", borderBottom: "1px solid var(--line)" }}><div><strong>{line.name}</strong><div style={{ color: "var(--muted)", fontSize: 12 }}>{formatRupees(line.unitPriceMinor)} × {line.quantity}</div></div><div style={{ display: "flex", alignItems: "center", gap: 8 }}><button className="touch secondary-action" onClick={() => setCart((items) => items.flatMap((item) => item.productId !== line.productId ? [item] : item.quantity <= 1 ? [] : [{ ...item, quantity: item.quantity - 1, totalMinor: (item.quantity - 1) * item.unitPriceMinor }]))}>−</button><strong>{line.quantity}</strong><button className="touch secondary-action" onClick={() => setCart((items) => items.map((item) => item.productId === line.productId ? { ...item, quantity: item.quantity + 1, totalMinor: (item.quantity + 1) * item.unitPriceMinor } : item))}>＋</button><strong style={{ minWidth: 76, textAlign: "right" }}>{formatRupees(line.totalMinor)}</strong></div></div>)}</section>}
    <section><div className="section-heading"><div><h2>Products / பொருட்கள்</h2><p>Inventory count is derived from stock movements.</p></div><input className="touch search-input" aria-label="Search products" placeholder="Search products / தேடுக" value={query} onChange={(event) => setQuery(event.target.value)} /></div><div className="product-grid">{visible.map((product) => { const stock = stockFor(movements, product.id); const isLow = stock <= product.stockThreshold; return <article className={`product-card ${isLow ? "is-low" : ""}`} key={product.id}><button className="product-remove" aria-label={`Remove ${product.name}`} title={`Remove ${product.name}`} onClick={async () => { await archiveProduct(product.id); setCart((current) => current.filter((line) => line.productId !== product.id)); setNotice("Product removed locally"); await refresh(); }}>−</button><div className="product-main"><div className="product-icon">{product.category === "Beverages" ? "🥤" : product.category === "Household" ? "🧴" : "🧺"}</div><div className="product-copy"><strong>{product.tamilName || product.name}</strong><span>{product.name} · {formatRupees(product.sellingPriceMinor)}</span></div><div className="stock-number"><strong>{stock}</strong><span>{product.unit} · {isLow ? "Low" : "in stock"}</span></div></div><div className="product-actions"><button className="stock-action" onClick={() => addToBill(product)}>＋ Add to bill</button><button className="stock-action" onClick={async () => { await addStockMovement({ productId: product.id, type: "STOCK_IN", quantity: 1, unit: product.unit, note: "Quick stock-in" }); setNotice("Stock updated locally"); await syncAndRefresh(); }}>＋ Stock</button></div></article>; })}</div></section>
    {showProduct && <ProductModal onClose={() => setShowProduct(false)} onSave={async (input) => { await createProduct(input); setShowProduct(false); setNotice("Product saved locally · ready to sync"); await syncAndRefresh(); }} />}
  </div></main>;
}

function Metric({ label, value, detail, tone = "normal" }: { label: string; value: string; detail: string; tone?: "normal" | "warning" }) { return <div className={`metric-card ${tone === "warning" ? "metric-warning" : ""}`}><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>; }

function ProductModal({ onClose, onSave }: { onClose: () => void; onSave: (input: { name: string; tamilName?: string; category: string; unit: ProductUnit; sellingPriceMinor: number; costPriceMinor: number; stockThreshold: number; openingStock: number }) => Promise<void> }) {
  const [name, setName] = useState(""); const [tamilName, setTamilName] = useState(""); const [category, setCategory] = useState("Grocery"); const [unit, setUnit] = useState<ProductUnit>("packet"); const [sell, setSell] = useState(""); const [cost, setCost] = useState(""); const [threshold, setThreshold] = useState("5"); const [opening, setOpening] = useState("");
  return <Modal title="Add product / பொருள் சேர்க்க" onClose={onClose}><label>Product name<input autoFocus className="touch" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Aachi masala" /></label><label>Tamil name<input className="touch" value={tamilName} onChange={(e) => setTamilName(e.target.value)} placeholder="தமிழ் பெயர் (optional)" /></label><div className="form-grid"><label>Category<input className="touch" value={category} onChange={(e) => setCategory(e.target.value)} /></label><label>Unit<select className="touch" value={unit} onChange={(e) => setUnit(e.target.value as ProductUnit)}><option value="piece">Piece</option><option value="packet">Packet</option><option value="kg">Kg</option><option value="litre">Litre</option><option value="box">Box</option></select></label><label>Sell price ₹<input className="touch" inputMode="decimal" value={sell} onChange={(e) => setSell(e.target.value)} /></label><label>Cost price ₹<input className="touch" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></label><label>Low-stock alert<input className="touch" inputMode="numeric" value={threshold} onChange={(e) => setThreshold(e.target.value)} /></label><label>Opening stock<input className="touch" inputMode="numeric" value={opening} onChange={(e) => setOpening(e.target.value)} /></label></div><button className="touch primary-button full-button" disabled={!name.trim() || !sell} onClick={() => void onSave({ name: name.trim(), tamilName: tamilName.trim() || undefined, category, unit, sellingPriceMinor: money(sell), costPriceMinor: money(cost), stockThreshold: Number(threshold) || 0, openingStock: Number(opening) || 0 })}>Save locally / சேமிக்க</button></Modal>;
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) { return <div className="modal-backdrop" onClick={onClose}><div className="modal-card" onClick={(event) => event.stopPropagation()}><div className="modal-heading"><h2>{title}</h2><button className="close-button" onClick={onClose} aria-label="Close">×</button></div>{children}</div></div>; }
