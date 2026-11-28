"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { addStockMovement, createProduct, db, formatRupees, seedDemoData, stockFor } from "@/lib/db";
import type { Product, ProductUnit, StockMovement, StockMovementType } from "@/lib/types";

const templates = [
  { label: "Grocery / மளிகை", category: "Grocery", unit: "packet" as ProductUnit, threshold: 5 },
  { label: "Beverages / பானங்கள்", category: "Beverages", unit: "piece" as ProductUnit, threshold: 6 },
  { label: "Household / வீட்டு பொருட்கள்", category: "Household", unit: "piece" as ProductUnit, threshold: 3 },
];

const money = (value: string) => Math.round(Number(value || 0) * 100);

export default function InventoryPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [query, setQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [selected, setSelected] = useState<Product | null>(null);
  const [notice, setNotice] = useState("Your inventory is saved on this device first.");

  const refresh = async () => { setProducts(await db.products.where("storeId").equals("11111111-1111-4111-8111-111111111111").toArray()); setMovements(await db.stockMovements.toArray()); };
  useEffect(() => { void seedDemoData().then(refresh); }, []);

  const visible = products.filter((product) => !product.archivedAt && `${product.name} ${product.tamilName ?? ""} ${product.category}`.toLowerCase().includes(query.toLowerCase()));
  const lowStock = visible.filter((product) => stockFor(movements, product.id) <= product.stockThreshold).length;
  const inventoryValue = visible.reduce((total, product) => total + stockFor(movements, product.id) * product.costPriceMinor, 0);
  const pending = movements.filter((movement) => movement.syncState !== "SYNCED").length;

  const saveProduct = async (input: { name: string; tamilName: string; category: string; unit: ProductUnit; sellingPriceMinor: number; costPriceMinor: number; stockThreshold: number; openingStock: number }) => {
    await createProduct(input);
    setShowForm(false);
    setNotice("Saved locally · ready to sync when you are online");
    await refresh();
  };

  const addMovement = async (type: StockMovementType, quantity: number) => {
    if (!selected || quantity <= 0) return;
    await addStockMovement({ productId: selected.id, type, quantity, unit: selected.unit, note: type === "STOCK_IN" ? "Quick stock-in" : "Quick stock-out" });
    setNotice("Stock updated locally");
    setSelected(null);
    await refresh();
  };

  return <main className="app-shell"><header className="topbar"><div className="content inventory-header"><div><Link href="/" className="back-link">← கணக்கு / Ledger</Link><h1>Inventory / சரக்கு</h1><p>Know what is on your shelf, even without internet.</p></div><button className="touch primary-button" onClick={() => setShowForm(true)}>＋ Add product</button></div></header><div className="content fade-in">
    <div className="offline-banner"><span className="status-dot" /> {notice}<span className="pending-pill">{pending} pending</span></div>
    <section className="inventory-metrics"><Metric label="Products" value={String(visible.length)} detail={`${lowStock} low stock`} /><Metric label="Inventory value" value={formatRupees(inventoryValue)} detail="at cost price" /><Metric label="Low stock" value={String(lowStock)} detail="needs attention" tone={lowStock ? "warning" : "normal"} /></section>
    <section className="quick-panel"><div><strong>Quick add from a template</strong><p>Start with a familiar shop category and edit anytime.</p></div><div className="template-row">{templates.map((template) => <button key={template.category} className="template-chip" onClick={() => setShowForm(true)}><span>{template.category === "Grocery" ? "🧺" : template.category === "Beverages" ? "🥤" : "🧴"}</span>{template.label}</button>)}</div></section>
    <section><div className="section-heading"><div><h2>Products</h2><p>{visible.length ? "Tap a product for quick stock actions." : "Your inventory will appear here."}</p></div><input className="touch search-input" aria-label="Search products" placeholder="Search products / தேடுக" value={query} onChange={(event) => setQuery(event.target.value)} /></div><div className="product-grid">{visible.map((product) => { const stock = stockFor(movements, product.id); const isLow = stock <= product.stockThreshold; return <article className={`product-card ${isLow ? "is-low" : ""}`} key={product.id}><button className="product-main" onClick={() => setSelected(product)}><div className="product-icon">{product.category === "Beverages" ? "🥤" : product.category === "Household" ? "🧴" : "🧺"}</div><div className="product-copy"><strong>{product.tamilName || product.name}</strong><span>{product.tamilName ? product.name : product.category} · {product.unit}</span></div><div className="stock-number"><strong>{stock}</strong><span>{isLow ? "Low stock" : "in stock"}</span></div></button><div className="product-actions"><button className="stock-action" onClick={async () => { await addStockMovement({ productId: product.id, type: "STOCK_IN", quantity: 1, unit: product.unit, note: "Quick stock-in" }); setNotice("Stock updated locally"); await refresh(); }}>＋ 1</button><button className="stock-action" onClick={() => setSelected(product)}>Manage</button></div></article>; })}</div></section>
    {showForm && <ProductModal onClose={() => setShowForm(false)} onSave={saveProduct} />}
    {selected && <StockModal product={selected} currentStock={stockFor(movements, selected.id)} onClose={() => setSelected(null)} onAction={addMovement} />}
  </div></main>;
}

function Metric({ label, value, detail, tone = "normal" }: { label: string; value: string; detail: string; tone?: "normal" | "warning" }) { return <div className={`metric-card ${tone === "warning" ? "metric-warning" : ""}`}><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>; }

function ProductModal({ onClose, onSave }: { onClose: () => void; onSave: (input: { name: string; tamilName: string; category: string; unit: ProductUnit; sellingPriceMinor: number; costPriceMinor: number; stockThreshold: number; openingStock: number }) => Promise<void> }) { const [name, setName] = useState(""); const [tamilName, setTamilName] = useState(""); const [category, setCategory] = useState("Grocery"); const [unit, setUnit] = useState<ProductUnit>("packet"); const [sell, setSell] = useState(""); const [cost, setCost] = useState(""); const [threshold, setThreshold] = useState("5"); const [opening, setOpening] = useState(""); return <Modal title="Add product / பொருள் சேர்க்க" onClose={onClose}><div className="template-row modal-templates">{templates.map((item) => <button key={item.category} className="template-chip" onClick={() => { setCategory(item.category); setUnit(item.unit); setThreshold(String(item.threshold)); }}>{item.label}</button>)}</div><label>Product name<input autoFocus className="touch" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Aachi masala" /></label><label>Tamil name<input className="touch" value={tamilName} onChange={(e) => setTamilName(e.target.value)} placeholder="தமிழ் பெயர் (optional)" /></label><div className="form-grid"><label>Category<input className="touch" value={category} onChange={(e) => setCategory(e.target.value)} /></label><label>Unit<select className="touch" value={unit} onChange={(e) => setUnit(e.target.value as ProductUnit)}><option value="piece">Piece</option><option value="packet">Packet</option><option value="kg">Kg</option><option value="litre">Litre</option><option value="box">Box</option></select></label><label>Sell price ₹<input className="touch" inputMode="decimal" value={sell} onChange={(e) => setSell(e.target.value)} /></label><label>Cost price ₹<input className="touch" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></label><label>Low-stock alert<input className="touch" inputMode="numeric" value={threshold} onChange={(e) => setThreshold(e.target.value)} /></label><label>Opening stock<input className="touch" inputMode="numeric" value={opening} onChange={(e) => setOpening(e.target.value)} /></label></div><button className="touch primary-button full-button" disabled={!name.trim() || !sell} onClick={() => onSave({ name: name.trim(), tamilName: tamilName.trim(), category, unit, sellingPriceMinor: money(sell), costPriceMinor: money(cost), stockThreshold: Number(threshold) || 0, openingStock: Number(opening) || 0 })}>Save locally / சேமிக்க</button></Modal>; }

function StockModal({ product, currentStock, onClose, onAction }: { product: Product; currentStock: number; onClose: () => void; onAction: (type: StockMovementType, quantity: number) => Promise<void> }) { const [quantity, setQuantity] = useState("1"); return <Modal title={`${product.tamilName || product.name} · Stock`} onClose={onClose}><div className="stock-hero"><span>Current stock</span><strong>{currentStock} {product.unit}</strong></div><label>Quantity<input autoFocus className="touch" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/[^0-9]/g, ""))} /></label><div className="action-grid"><button className="touch stock-in-button" onClick={() => void onAction("STOCK_IN", Number(quantity))}>＋ Stock in</button><button className="touch stock-out-button" disabled={Number(quantity) > currentStock} onClick={() => void onAction("STOCK_OUT", Number(quantity))}>− Stock out</button><button className="touch damage-button" disabled={Number(quantity) > currentStock} onClick={() => void onAction("DAMAGE", Number(quantity))}>Report damage</button></div></Modal>; }

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) { return <div className="modal-backdrop" onClick={onClose}><div className="modal-card" onClick={(e) => e.stopPropagation()}><div className="modal-heading"><h2>{title}</h2><button className="close-button" onClick={onClose} aria-label="Close">×</button></div>{children}</div></div>; }
