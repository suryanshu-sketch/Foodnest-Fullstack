import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, toast, haversineKm } from "../api";
import { useStore } from "../store.jsx";
import { Ph, Logo } from "../components.jsx";
import { NutriChip, NutritionModal, DailyTracker, HealthProfileModal } from "../health.jsx";
import { WeatherBanner, DeliveryEta } from "../extras.jsx";

/* ================= HOME ================= */
export function Home() {
  const nav = useNavigate();
  const { detectLocation, geo } = useStore();
  const [q, setQ] = useState("");
  const [sg, setSg] = useState(null);
  useEffect(() => {
    if (q.trim().length < 2) { setSg(null); return; }
    const t = setTimeout(() => api("/api/search?q=" + encodeURIComponent(q)).then(setSg).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q]);
  const dishes = [
    { n: "Pizza", e: "🍕", img: "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=300&q=80" },
    { n: "Biryani", e: "🍛", img: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=300&q=80" },
    { n: "Dosa", e: "🥞", img: "https://images.unsplash.com/photo-1668236543090-82eba5ee5976?w=300&q=80" },
    { n: "Noodles", e: "🍜", img: "https://images.unsplash.com/photo-1612929633738-8fe44f7ec841?w=300&q=80" },
    { n: "Momos", e: "🥟", img: "https://images.unsplash.com/photo-1625398407796-82650a8c135f?w=300&q=80" },
    { n: "Dessert", e: "🍰", img: "https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?w=300&q=80" },
    { n: "Coffee", e: "☕", img: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=300&q=80" },
  ];
  return (
    <>
      <header className="hero">
        <div className="hero-center">
          <h1 className="hero-logo"><Logo size="logo-hero" /></h1>
          <p className="hero-tag">Discover the best food & drinks in <b>{geo ? geo.label : "Katpadi"}</b></p>
          <div className="searchbar">
            <div className="loc"><span className="pin">📍</span>
              <button className="loc-btn" onClick={detectLocation}>{geo ? geo.label : "Detect my location (GPS)"}</button>
            </div>
            <div className="divider" />
            <div className="q">
              <span className="mag">🔍</span>
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search for restaurant, cuisine or a dish" />
              {sg && (sg.restaurants.length + sg.dishes.length > 0) && (
                <div className="suggest">
                  {sg.restaurants.length > 0 && <div className="sg-head">Restaurants</div>}
                  {sg.restaurants.map(r => (
                    <div key={"r" + r.id} className="sg-row" onClick={() => nav("/restaurant/" + r.id)}>
                      <Ph img={r.img} emoji={r.emoji} className="" />
                      <div><div className="t">{r.name}</div><div className="s">{r.cuisine}</div></div>
                    </div>))}
                  {sg.dishes.length > 0 && <div className="sg-head">Dishes</div>}
                  {sg.dishes.map(d => (
                    <div key={"d" + d.id} className="sg-row" onClick={() => nav("/restaurant/" + d.restaurant_id)}>
                      <Ph img={d.img} emoji={d.emoji} className="" />
                      <div><div className="t">{d.name} · ₹{d.price}</div><div className="s">{d.restaurant_name}</div></div>
                    </div>))}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <section className="wrap">
        <div className="tiles">
          <Tile img="https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=700&q=80" t="Order Online" s="Stay home and order to your doorstep" to="/restaurants" />
          <Tile img="https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=700&q=80" t="Dining" s="View the city's favourite dining venues" to="/restaurants" />
          <Tile img="https://images.unsplash.com/photo-1526367790999-0150786686a2?w=700&q=80" t="Live Tracking" s="Watch your order move in real time" to="/orders" />
        </div>
      </section>


      <WeatherBanner />

      <section className="wrap">
        <h2 className="sec-title">Collections</h2>
        <p className="sec-sub">Explore curated lists of top restaurants, cafes and bars in {geo ? geo.label : "Katpadi"}</p>
        <div className="collections">
          {[
            { t: "Trending this week", s: "12 places", img: "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=600&q=80" },
            { t: "Best of South Indian", s: "8 places", img: "https://images.unsplash.com/photo-1630383249896-424e482df921?w=600&q=80" },
            { t: "Pizza Perfection", s: "6 places", img: "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=600&q=80" },
            { t: "Late Night Cravings", s: "10 places", img: "https://images.unsplash.com/photo-1552611052-33e04de081de?w=600&q=80" },
          ].map(col => (
            <div key={col.t} className="col-card" onClick={() => nav("/restaurants")}>
              <img src={col.img} alt="" loading="lazy" onError={e => e.target.remove()} />
              <div className="cap">{col.t}<small>{col.s} ›</small></div>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap">
        <h2 className="sec-title">Inspiration for your first order</h2>
        <div className="dish-circles">
          {dishes.map(d => (
            <div key={d.n} className="circle" onClick={() => nav("/restaurants?q=" + d.n)}>
              <Ph img={d.img} emoji={d.e} className="ph" /><span>{d.n}</span>
            </div>))}
        </div>
      </section>
    </>
  );
}
function Tile({ img, t, s, to }) {
  const nav = useNavigate();
  return (
    <article className="tile" onClick={() => nav(to)}>
      <img src={img} alt="" onError={e => e.target.remove()} />
      <div className="tile-body"><h3>{t}</h3><p>{s}</p></div>
    </article>
  );
}

/* ================= RESTAURANTS LIST ================= */
export function Restaurants() {
  const { geo } = useStore();
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("All");
  const [q, setQ] = useState(new URLSearchParams(location.search).get("q") || "");
  useEffect(() => {
    api("/api/restaurants").then(setList).catch(e => toast(e.message)).finally(() => setLoading(false));
  }, []);
  const cuisines = useMemo(() => ["All", ...new Set(list.flatMap(r => r.cuisine.split(",").map(c => c.trim())))], [list]);
  const dist = (r) => geo && r.lat ? haversineKm(geo.lat, geo.lng, r.lat, r.lng) : null;
  const shown = useMemo(() => {
    let l = list.filter(r =>
      (filter === "All" || r.cuisine.includes(filter)) &&
      (r.name + r.cuisine + (r.tagline || "")).toLowerCase().includes(q.toLowerCase()));
    if (geo) l = l.slice().sort((a, b) => dist(a) - dist(b));
    return l;
  }, [list, filter, q, geo]);
  return (
    <div className="wrap">
      <WeatherBanner />
      <div className="list-search"><span>🔍</span>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search for restaurant, cuisine or a dish" /></div>
      <div className="chips">
        {cuisines.map(c => <button key={c} className={"chip" + (filter === c ? " on" : "")} onClick={() => setFilter(c)}>{c}</button>)}
      </div>
      <h2 className="sec-title">
        {loading ? "Finding restaurants…" : `${shown.length} delivery restaurant${shown.length === 1 ? "" : "s"} ${geo ? "near " + geo.label : "in Katpadi"}`}
      </h2>
      {loading && (
        <div className="rest-grid">
          {[...Array(6)].map((_, i) => (
            <div className="rc skel" key={i}>
              <div className="rc-img sk" /><div className="sk-line w60" /><div className="sk-line w90" />
            </div>))}
        </div>
      )}
      {!loading && shown.length === 0 && <p className="empty">No restaurants match that search.</p>}
      <div className="rest-grid">
        {shown.map((r, i) => (
          <Link to={"/restaurant/" + r.id} key={r.id} className="rc" style={{ animationDelay: i * 60 + "ms" }}>
            <div className="rc-img">{r.emoji}
              {r.img && <img src={r.img} alt="" loading="lazy" onError={e => e.target.remove()} />}
              {r.offer && <span className="rc-offer">{r.offer}</span>}
              <span className="rc-eta">{r.eta}</span>
            </div>
            <div className="rc-body">
              <div className="rc-top"><h3>{r.name}</h3><span className="rating">{r.rating} ★</span></div>
              <div className="rc-sub"><span>{r.cuisine}</span><span>₹{r.price_for_two} for two</span></div>
              {dist(r) !== null && <div className="rc-dist">📍 {dist(r).toFixed(1)} km away</div>}
            </div>
          </Link>))}
      </div>
    </div>
  );
}

/* ================= RESTAURANT MENU ================= */
export function Restaurant() {
  const { id } = useParams();
  const { addToCart, geo } = useStore();
  const [r, setR] = useState(null);
  const [nutriItem, setNutriItem] = useState(null);
  useEffect(() => { api("/api/restaurants/" + id).then(setR).catch(e => toast(e.message)); }, [id]);
  if (!r) return <div className="wrap"><p className="empty">Loading menu…</p></div>;
  const d = geo && r.lat ? haversineKm(geo.lat, geo.lng, r.lat, r.lng) : null;
  return (
    <div className="wrap">
      <div className="crumbs"><Link to="/">Home</Link> / <Link to="/restaurants">Restaurants</Link> / <span>{r.name}</span></div>
      <div className="rest-head">
        <Ph img={r.img} emoji={r.emoji} className="rh-img" />
        <div className="rh-info">
          <h2>{r.name}</h2>
          <div className="cui">{r.cuisine}</div>
          <div className="rh-meta">
            <span className="rating">{r.rating} ★</span><span>🕒 {r.eta}</span>
            <span>₹{r.price_for_two} for two</span>
            {d !== null && <span>📍 {d.toFixed(1)} km</span>}
            <DeliveryEta restaurantId={r.id} />
          </div>
          {r.offer && <div className="rh-offer">🏷️ {r.offer}</div>}
        </div>
      </div>
      <div className="menu-list">
        {r.menu.filter(m => m.available).map((m, i) => (
          <div className="menu-item" key={m.id} style={{ animationDelay: i * 50 + "ms" }}>
            <div className="mi-info">
              <div className={"veg " + (m.veg ? "v" : "nv")} />
              <h4>{m.name}</h4>
              <div className="p">₹{m.price}</div>
              <div className="d">{m.description}</div>
              <NutriChip item={m} onOpen={() => setNutriItem(m.id)} />
            </div>
            <div className="mi-photo">
              <Ph img={m.img} emoji={m.emoji} className="mi-ph" />
              <button className="add" onClick={() => addToCart(m)}>ADD</button>
            </div>
          </div>))}
      </div>
      {nutriItem && <NutritionModal itemId={nutriItem} close={() => setNutriItem(null)} />}
    </div>
  );
}

/* ================= ORDERS ================= */
const STAGES = ["Order Placed", "Preparing", "Out for Delivery", "Delivered"];
const fmtTime = iso => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function Orders() {
  const { user } = useStore();
  const [orders, setOrders] = useState([]);
  const [showHp, setShowHp] = useState(false);
  useEffect(() => {
    if (!user) return;
    const load = () => api("/api/orders").then(setOrders).catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [user]);
  if (!user) return <div className="wrap"><p className="empty">Please <Link to="/login">log in</Link> to see your orders.</p></div>;
  return (
    <div className="wrap">
      <div className="orders-head">
        <div>
          <h2 className="sec-title">My orders</h2>
          <p className="sec-sub">Status refreshes automatically as the restaurant updates it.</p>
        </div>
        <button className="btn hp-btn" onClick={() => setShowHp(true)}>🧠 Health profile</button>
      </div>
      <DailyTracker />
      <div className="orders">
        {orders.length === 0 && <p className="empty">No orders yet — your first one is a few taps away.</p>}
        {orders.map(o => {
          const cur = STAGES.indexOf(o.status);
          return (
            <article className="order-card" key={o.id}>
              <div className="oc-top"><h4>{o.restaurantEmoji} {o.restaurantName}</h4>
                <span className={"badge " + (o.status === "Delivered" ? "done" : o.status === "Cancelled" ? "" : "now")}>{o.status}</span></div>
              <div className="oc-id">ORDER #{o.id} · {fmtTime(o.placed_at)} · {o.payment_method}</div>
              <ul>{o.items.map((it, i) => <li key={i}><span>{it.qty} × {it.name}</span><span>₹{it.price * it.qty}</span></li>)}</ul>
              {o.discount > 0 && <div className="oc-disc">Coupon {o.coupon}: − ₹{o.discount}</div>}
              <div className="oc-total"><span>Total paid</span><span>₹{o.total}</span></div>
              {o.status !== "Cancelled" && (
                <div className="track">
                  {STAGES.map((s, i) => {
                    const ev = (o.timeline || []).find(t => t.status === s);
                    const cls = i < cur || (s === "Delivered" && cur === 3) ? "done" : i === cur ? "now" : "";
                    return (
                      <div className={"stage " + cls} key={s}>
                        <div><div className="dot" />{i < STAGES.length - 1 && <div className="bar" />}</div>
                        <div><span>{s}</span>{ev && <small>{fmtTime(ev.at)}</small>}</div>
                      </div>);
                  })}
                </div>)}
            </article>);
        })}
      </div>
      {showHp && <HealthProfileModal close={() => setShowHp(false)} />}
    </div>
  );
}

/* ================= LOGIN / SIGNUP ================= */
export function Login() {
  const { login } = useStore();
  const nav = useNavigate();
  const [mode, setMode] = useState("login");
  const [role, setRole] = useState("customer");
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const submit = async () => {
    if (busy) return;
    setBusy(true); setErr("");
    try {
      const body = mode === "login" ? { email: f.email, password: f.password } : { ...f, role };
      const d = await api("/api/auth/" + mode, { method: "POST", body: JSON.stringify(body) });
      login(d.token, d.user);
      toast(`Welcome, ${d.user.name}!`);
      nav(d.user.role === "admin" ? "/admin" : d.user.role === "vendor" ? "/vendor" : "/restaurants");
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };
  const fill = (email, password) => setF({ ...f, email, password });
  return (
    <div className="wrap auth-wrap">
      <div className="auth-split">
        <div className="auth-side">
          <Logo size="logo-nav" />
          <h2>Good food is<br />waiting for you.</h2>
          <p>Track live orders, unlock coupons, get AI nutrition advice and never miss a price drop.</p>
          <div className="auth-emojis" aria-hidden="true"><span>🍕</span><span>🍛</span><span>🥟</span><span>🍰</span><span>☕</span></div>
        </div>
        <div className="auth-card">
          <h2>{mode === "login" ? "Welcome back 👋" : "Create your account"}</h2>
          <p className="auth-sub">{mode === "login" ? "Log in to continue ordering" : "Join FoodNest in under a minute"}</p>
          {mode === "register" && (
            <>
              <div className="role-tabs">
                <button className={role === "customer" ? "on" : ""} onClick={() => setRole("customer")}>🍽️ Customer</button>
                <button className={role === "vendor" ? "on" : ""} onClick={() => setRole("vendor")}>🏪 Restaurant owner</button>
              </div>
              <label className="field">Full name
                <div className="input-ico"><span>👤</span>
                  <input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Your name" /></div></label>
            </>)}
          <label className="field">Email
            <div className="input-ico"><span>✉️</span>
              <input type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="you@example.com" /></div></label>
          <label className="field">Password
            <div className="input-ico"><span>🔒</span>
              <input type={showPw ? "text" : "password"} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} onKeyDown={e => e.key === "Enter" && submit()} placeholder="••••••••" />
              <button type="button" className="pw-toggle" onClick={() => setShowPw(s => !s)}>{showPw ? "🙈" : "👁️"}</button></div></label>
          <button className="btn red wide" onClick={submit} disabled={busy}>
            {busy ? "Please wait…" : mode === "login" ? "Log in" : "Sign up"}</button>
          {err && <p className="form-error">{err}</p>}
          <p className="hint center">
            {mode === "login"
              ? <>New to FoodNest? <a href="#" onClick={e => { e.preventDefault(); setMode("register"); }}>Create account</a></>
              : <>Already registered? <a href="#" onClick={e => { e.preventDefault(); setMode("login"); }}>Log in</a></>}
          </p>
          {mode === "login" && (
            <div className="demo-fill">
              <span>Try a demo:</span>
              <button className="c-chip" onClick={() => fill("admin@foodnest.app", "admin123")}>🛡️ Admin</button>
              <button className="c-chip" onClick={() => fill("vendor@foodnest.app", "vendor123")}>🏪 Vendor</button>
            </div>)}
        </div>
      </div>
    </div>
  );
}
