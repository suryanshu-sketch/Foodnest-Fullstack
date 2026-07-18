import { useEffect, useRef, useState } from "react";
import { api, toast } from "../api";
import { useStore } from "../store.jsx";
import { Ph } from "../components.jsx";
import { FundPanel } from "../extras.jsx";

const STATUSES = ["Order Placed", "Preparing", "Out for Delivery", "Delivered", "Cancelled"];
const fmtTime = iso => new Date(iso).toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/* ================= VENDOR DASHBOARD ================= */
export function Vendor() {
  const { user } = useStore();
  const [tab, setTab] = useState("orders");
  if (!user || (user.role !== "vendor" && user.role !== "admin"))
    return <div className="wrap"><p className="empty">This page is for restaurant owners. Log in with a vendor account.</p></div>;
  return (
    <div className="wrap">
      <h2 className="sec-title">🏪 Vendor dashboard</h2>
      <div className="dash-tabs">
        <button className={tab === "orders" ? "on" : ""} onClick={() => setTab("orders")}>Incoming orders</button>
        <button className={tab === "menu" ? "on" : ""} onClick={() => setTab("menu")}>My restaurants & menu</button>
      </div>
      {tab === "orders" ? <VendorOrders /> : <VendorMenu />}
    </div>
  );
}

function VendorOrders() {
  const [orders, setOrders] = useState([]);
  const load = () => api("/api/vendor/orders").then(setOrders).catch(e => toast(e.message));
  useEffect(() => { load(); const t = setInterval(load, 6000); return () => clearInterval(t); }, []);
  const setStatus = async (id, status) => {
    try { await api(`/api/orders/${id}/status`, { method: "PUT", body: JSON.stringify({ status }) }); toast(`Order #${id} → ${status}`); load(); }
    catch (e) { toast(e.message); }
  };
  return (
    <div className="v-orders">
      {orders.length === 0 && <p className="empty">No orders yet. They'll appear here the moment a customer pays.</p>}
      {orders.map(o => (
        <article className="v-order" key={o.id}>
          <div className="vo-head">
            <div><b>#{o.id}</b> · {o.restaurantName} <small>· {fmtTime(o.placed_at)}</small></div>
            <span className={"badge " + (o.status === "Delivered" ? "done" : "now")}>{o.status}</span>
          </div>
          <div className="vo-cust">👤 {o.customerName} · Paid ₹{o.total} via {o.payment_method}</div>
          <ul>{o.items.map((it, i) => <li key={i}>{it.qty} × {it.name}</li>)}</ul>
          <div className="vo-actions">
            {STATUSES.filter(s => s !== o.status).map(s =>
              <button key={s} className={"st-btn" + (s === "Cancelled" ? " danger" : "")} onClick={() => setStatus(o.id, s)}>{s}</button>)}
          </div>
        </article>))}
    </div>
  );
}

function VendorMenu() {
  const [rests, setRests] = useState([]);
  const [sel, setSel] = useState(null);       // selected restaurant (with menu)
  const [editItem, setEditItem] = useState(null); // null | {} (new) | item
  const [newRest, setNewRest] = useState(false);
  const load = async () => {
    const rs = await api("/api/vendor/restaurants");
    setRests(rs);
    if (sel) setSel(await api("/api/restaurants/" + sel.id));
  };
  useEffect(() => { load().catch(e => toast(e.message)); }, []);
  const open = async (r) => setSel(await api("/api/restaurants/" + r.id));
  const del = async (itemId) => {
    if (!confirm("Delete this item?")) return;
    await api("/api/menu/" + itemId, { method: "DELETE" });
    toast("Item deleted"); open(sel);
  };
  const toggleAvail = async (m) => {
    await api("/api/menu/" + m.id, { method: "PUT", body: JSON.stringify({ available: !m.available }) });
    open(sel);
  };
  return (
    <div>
      <div className="v-rest-row">
        {rests.map(r => (
          <button key={r.id} className={"chip" + (sel?.id === r.id ? " on" : "")} onClick={() => open(r)}>{r.emoji} {r.name}</button>))}
        <button className="chip add-chip" onClick={() => setNewRest(true)}>＋ New restaurant</button>
      </div>

      {sel && (
        <div className="v-menu">
          <div className="vm-head">
            <h3>{sel.name} — menu</h3>
            <button className="btn red" onClick={() => setEditItem({})}>＋ Add item</button>
          </div>
          <table className="admin-table">
            <thead><tr><th></th><th>Item</th><th>Price</th><th>Veg</th><th>Available</th><th>Actions</th></tr></thead>
            <tbody>
              {sel.menu.map(m => (
                <tr key={m.id}>
                  <td><Ph img={m.img} emoji={m.emoji} className="mini-ph" /></td>
                  <td>{m.name}<br /><small className="dim">{m.description}</small></td>
                  <td>₹{m.price}</td>
                  <td>{m.veg ? "🟢" : "🔴"}</td>
                  <td><button className="st-btn" onClick={() => toggleAvail(m)}>{m.available ? "In stock" : "Out of stock"}</button></td>
                  <td>
                    <button className="st-btn" onClick={() => setEditItem(m)}>Edit</button>{" "}
                    <button className="st-btn danger" onClick={() => del(m.id)}>Delete</button>
                  </td>
                </tr>))}
            </tbody>
          </table>
        </div>)}

      {editItem !== null && <ItemModal item={editItem} restaurantId={sel?.id} close={(saved) => { setEditItem(null); if (saved) open(sel); }} />}
      {newRest && <RestModal close={(saved) => { setNewRest(false); if (saved) load(); }} />}
    </div>
  );
}

/* -- image field with Cloudinary upload + URL fallback -- */
function ImageField({ value, onChange }) {
  const fileRef = useRef();
  const [busy, setBusy] = useState(false);
  const uploadFile = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const token = localStorage.getItem("fn_token");
      const fd = new FormData();
      fd.append("image", file);
      const res = await fetch("/api/upload", { method: "POST", headers: { Authorization: "Bearer " + token }, body: fd });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      onChange(d.url);
      toast("Image uploaded ✅");
    } catch (e) { toast(e.message); }
    finally { setBusy(false); }
  };
  return (
    <label className="field">Photo
      <div className="img-field">
        <input value={value || ""} onChange={e => onChange(e.target.value)} placeholder="Paste an image URL…" />
        <button type="button" className="st-btn" disabled={busy} onClick={() => fileRef.current.click()}>
          {busy ? "Uploading…" : "📤 Upload"}</button>
        <input type="file" accept="image/*" hidden ref={fileRef} onChange={e => uploadFile(e.target.files[0])} />
      </div>
    </label>
  );
}

function ItemModal({ item, restaurantId, close }) {
  const isNew = !item.id;
  const [f, setF] = useState({ name: item.name || "", price: item.price || "", description: item.description || "", veg: item.veg !== false, img: item.img || "", emoji: item.emoji || "🍲" });
  const [err, setErr] = useState("");
  const save = async () => {
    try {
      if (isNew) await api(`/api/restaurants/${restaurantId}/menu`, { method: "POST", body: JSON.stringify(f) });
      else await api(`/api/menu/${item.id}`, { method: "PUT", body: JSON.stringify(f) });
      toast(isNew ? "Item added" : "Item updated");
      close(true);
    } catch (e) { setErr(e.message); }
  };
  return (
    <div className="modal" onClick={e => e.target.classList.contains("modal") && close(false)}>
      <div className="modal-card">
        <div className="modal-head"><h3>{isNew ? "Add menu item" : "Edit item"}</h3><button className="icon-btn" onClick={() => close(false)}>✕</button></div>
        <label className="field">Name <input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <div className="field-row">
          <label className="field">Price (₹) <input type="number" value={f.price} onChange={e => setF({ ...f, price: +e.target.value })} /></label>
          <label className="field">Emoji <input value={f.emoji} onChange={e => setF({ ...f, emoji: e.target.value })} /></label>
        </div>
        <label className="field">Description <input value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></label>
        <ImageField value={f.img} onChange={img => setF({ ...f, img })} />
        <label className="check"><input type="checkbox" checked={f.veg} onChange={e => setF({ ...f, veg: e.target.checked })} /> Vegetarian</label>
        <button className="btn red wide" onClick={save}>{isNew ? "Add item" : "Save changes"}</button>
        {err && <p className="form-error">{err}</p>}
      </div>
    </div>
  );
}

function RestModal({ close }) {
  const [f, setF] = useState({ name: "", cuisine: "", tagline: "", emoji: "🍽️", img: "", eta: "25-35 min", price_for_two: 400, offer: "" });
  const [err, setErr] = useState("");
  const save = async () => {
    try {
      await api("/api/restaurants", { method: "POST", body: JSON.stringify(f) });
      toast("Restaurant created 🎉");
      close(true);
    } catch (e) { setErr(e.message); }
  };
  return (
    <div className="modal" onClick={e => e.target.classList.contains("modal") && close(false)}>
      <div className="modal-card">
        <div className="modal-head"><h3>New restaurant</h3><button className="icon-btn" onClick={() => close(false)}>✕</button></div>
        <label className="field">Name <input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <label className="field">Cuisine <input value={f.cuisine} onChange={e => setF({ ...f, cuisine: e.target.value })} placeholder="e.g. South Indian, Chinese" /></label>
        <label className="field">Tagline <input value={f.tagline} onChange={e => setF({ ...f, tagline: e.target.value })} /></label>
        <div className="field-row">
          <label className="field">Emoji <input value={f.emoji} onChange={e => setF({ ...f, emoji: e.target.value })} /></label>
          <label className="field">₹ for two <input type="number" value={f.price_for_two} onChange={e => setF({ ...f, price_for_two: +e.target.value })} /></label>
        </div>
        <label className="field">Offer <input value={f.offer} onChange={e => setF({ ...f, offer: e.target.value })} placeholder="e.g. 20% OFF on first order" /></label>
        <ImageField value={f.img} onChange={img => setF({ ...f, img })} />
        <button className="btn red wide" onClick={save}>Create restaurant</button>
        {err && <p className="form-error">{err}</p>}
      </div>
    </div>
  );
}

/* ================= ADMIN DASHBOARD ================= */
export function Admin() {
  const { user } = useStore();
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  useEffect(() => {
    if (!user || user.role !== "admin") return;
    const load = () => {
      api("/api/admin/stats").then(setStats).catch(e => toast(e.message));
      api("/api/admin/users").then(setUsers).catch(() => {});
    };
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [user]);
  if (!user || user.role !== "admin") return <div className="wrap"><p className="empty">Admin access only.</p></div>;
  if (!stats) return <div className="wrap"><p className="empty">Loading dashboard…</p></div>;
  return (
    <div className="wrap">
      <h2 className="sec-title">🛡️ Admin dashboard</h2>
      <div className="stats">
        <Stat n={stats.totalOrders} l="Total orders" />
        <Stat n={stats.activeOrders} l="Active now" />
        <Stat n={"₹" + stats.revenue} l="Revenue" />
        <Stat n={stats.customers} l="Customers" />
        <Stat n={stats.vendors} l="Vendors" />
        <Stat n={stats.restaurants} l="Restaurants" />
      </div>
      <h3 className="admin-sub">Recent orders</h3>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Order</th><th>Customer</th><th>Restaurant</th><th>Total</th><th>Payment</th><th>Status</th></tr></thead>
          <tbody>
            {stats.orders.map(o => (
              <tr key={o.id}><td>#{o.id}</td><td>{o.customerName}</td><td>{o.restaurantName}</td>
                <td>₹{o.total}</td><td>{o.payment_method}</td>
                <td><span className={"badge " + (o.status === "Delivered" ? "done" : "now")}>{o.status}</span></td></tr>))}
          </tbody>
        </table>
      </div>
      <FundPanel />
      <h3 className="admin-sub">Users</h3>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Role</th><th>Phone verified</th></tr></thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id}><td>{u.id}</td><td>{u.name}</td><td>{u.email}</td>
                <td><span className="badge">{u.role}</span></td><td>{u.phone_verified ? "✅" : "—"}</td></tr>))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
const Stat = ({ n, l }) => <div className="stat"><div className="num">{n}</div><div className="lbl">{l}</div></div>;
