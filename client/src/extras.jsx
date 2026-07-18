import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, toast } from "./api";
import { useStore } from "./store.jsx";
import { Ph } from "./components.jsx";

/* ============ Weather-aware recommendations (Open-Meteo) ============ */
export function WeatherBanner() {
  const { geo } = useStore();
  const [w, setW] = useState(null);
  const nav = useNavigate();
  useEffect(() => {
    const qs = geo ? `?lat=${geo.lat}&lng=${geo.lng}` : "";
    api("/api/weather-picks" + qs).then(setW).catch(() => {});
  }, [geo]);
  if (!w || !w.message || w.picks.length === 0) return null;
  return (
    <section className="wrap">
      <div className={"weather-banner " + w.mood}>
        <div className="wb-msg">{w.message}</div>
        <div className="wb-row">
          {w.picks.map(m => (
            <div key={m.id} className="wb-card" onClick={() => nav("/restaurant/" + m.restaurant_id)}>
              <Ph img={m.img} emoji={m.emoji} className="wb-ph" />
              <b>{m.name}</b>
              <small>{m.restaurant_name} · ₹{m.price}</small>
            </div>))}
        </div>
      </div>
    </section>
  );
}

/* ============ Delivery ETA (Google Maps API or distance estimate) ============ */
export function DeliveryEta({ restaurantId }) {
  const { geo } = useStore();
  const [eta, setEta] = useState(null);
  useEffect(() => {
    if (!geo) { setEta(null); return; }
    api(`/api/delivery-eta/${restaurantId}?lat=${geo.lat}&lng=${geo.lng}`).then(setEta).catch(() => {});
  }, [restaurantId, geo]);
  if (!eta || !eta.etaMin) return null;
  return <span className="eta-live">🛵 ~{eta.etaMin} min to you ({eta.distanceKm} km)</span>;
}

/* ============ Feed-a-Rider tip picker (checkout) ============ */
export function TipPicker({ tip, setTip }) {
  return (
    <div className="tip-block">
      <div className="tip-title">💛 Feed-a-Rider Fund <small>100% of tips become ₹100 meal vouchers for delivery riders</small></div>
      <div className="tip-chips">
        {[0, 10, 20, 30, 50].map(t => (
          <button key={t} className={"tip-chip" + (tip === t ? " on" : "")} onClick={() => setTip(t)}>
            {t === 0 ? "No tip" : "₹" + t}{t === 30 && <span className="pop-tag">POPULAR</span>}
          </button>))}
      </div>
    </div>
  );
}

/* ============ Admin: Feed-a-Rider Fund panel ============ */
export function FundPanel() {
  const [d, setD] = useState(null);
  const load = () => api("/api/admin/fund").then(setD).catch(() => {});
  useEffect(() => { load(); }, []);
  const issue = async () => {
    try {
      const r = await api("/api/admin/fund/issue", { method: "POST" });
      toast(r.message);
      load();
    } catch (e) { toast(e.message); }
  };
  if (!d) return null;
  const max = Math.max(1, ...d.byHour);
  return (
    <div className="fund-panel">
      <h3 className="admin-sub">💛 Feed-a-Rider Fund</h3>
      <div className="stats">
        <div className="stat"><div className="num">₹{d.totalTips}</div><div className="lbl">Tips collected</div></div>
        <div className="stat"><div className="num">{d.vouchersIssued}</div><div className="lbl">Meal vouchers issued</div></div>
        <div className="stat"><div className="num">₹{d.available}</div><div className="lbl">Available to convert</div></div>
      </div>
      <div className="break-ai">🤖 <b>Break scheduler:</b> {d.breakSuggestion}</div>
      <div className="hour-chart">
        {d.byHour.map((n, h) => (
          <div key={h} className="hc-col" title={`${h}:00 — ${n} orders`}>
            <div className="hc-bar" style={{ height: Math.round(n / max * 46) + 2 + "px" }} />
            {h % 6 === 0 && <small>{h}</small>}
          </div>))}
      </div>
      <div className="fund-riders">
        <table className="admin-table">
          <thead><tr><th>Rider</th><th>Vouchers</th><th>Meals redeemed</th></tr></thead>
          <tbody>
            {d.riders.map(r => (
              <tr key={r.id}><td>{r.emoji} {r.name}</td><td>{r.vouchers} 🎟️</td><td>{r.meals_redeemed}</td></tr>))}
          </tbody>
        </table>
      </div>
      <button className="btn red" onClick={issue} disabled={d.available < 100}>
        Convert ₹{Math.floor(d.available / 100) * 100} into {Math.floor(d.available / 100)} voucher{Math.floor(d.available / 100) === 1 ? "" : "s"}
      </button>
    </div>
  );
}
