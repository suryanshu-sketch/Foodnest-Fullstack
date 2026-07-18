import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, toast } from "./api";
import { useStore } from "./store.jsx";
import { Ph } from "./components.jsx";

/* ================= Nutrition chip on menu items ================= */
export function NutriChip({ item, onOpen }) {
  const v = item.calories >= 500 ? "heavy" : item.calories <= 250 ? "good" : "okay";
  const icon = v === "good" ? "🟢" : v === "okay" ? "🟡" : "🔴";
  return (
    <button className="nutri-chip" onClick={onOpen} title="View nutrition & ask AI">
      🔥 {item.calories} kcal · {icon}
    </button>
  );
}

/* ================= Nutrition modal (label + verdict + AI Q&A + swap) ===== */
export function NutritionModal({ itemId, close }) {
  const { addToCart } = useStore();
  const [d, setD] = useState(null);
  const [qn, setQn] = useState("");
  const [answer, setAnswer] = useState("");
  const [asking, setAsking] = useState(false);
  const [swap, setSwap] = useState(null);
  const nav = useNavigate();

  useEffect(() => {
    api(`/api/menu/${itemId}/nutrition`).then(setD).catch(e => toast(e.message));
    if (localStorage.getItem("fn_token"))
      api(`/api/track/view/${itemId}`, { method: "POST" }).catch(() => {});
  }, [itemId]);

  const ask = async (text) => {
    const question = text || qn;
    if (!question.trim()) return;
    setAsking(true); setAnswer("");
    try {
      const r = await api("/api/health/ask", { method: "POST", body: JSON.stringify({ itemId, question }) });
      setAnswer(r.answer);
    } catch (e) { setAnswer(e.message === "Please log in first." ? "Log in to ask health questions." : e.message); }
    finally { setAsking(false); }
  };
  const getSwap = async () => {
    const r = await api(`/api/health/swap/${itemId}`);
    setSwap(r);
  };

  if (!d) return null;
  const { item, verdict, pros, cons, profileLabel, allergyFlags } = d;
  const vIcon = verdict === "good" ? "🟢 Good choice" : verdict === "okay" ? "🟡 Okay in moderation" : "🔴 Heavy — occasional treat";
  const pct = (n, max) => Math.min(100, Math.round(n / max * 100));

  return (
    <div className="modal" onClick={e => e.target.classList.contains("modal") && close()}>
      <div className="modal-card nutri-card">
        <div className="modal-head"><h3>{item.emoji} {item.name}</h3><button className="icon-btn" onClick={close}>✕</button></div>

        {allergyFlags.length > 0 && (
          <div className="allergy-warn">⚠️ May contain your listed allergen{allergyFlags.length > 1 ? "s" : ""}: <b>{allergyFlags.join(", ")}</b> — confirm with the restaurant.</div>
        )}

        <div className={"verdict " + verdict}>{vIcon} <small>for: {profileLabel}</small></div>

        <div className="nutri-label">
          <div className="nl-head">Nutrition (AI-estimated, per serving)</div>
          {[["Calories", item.calories, "kcal", 800], ["Protein", item.protein, "g", 40],
            ["Carbs", item.carbs, "g", 100], ["Fat", item.fat, "g", 40], ["Sodium", item.sodium, "mg", 1500]]
            .map(([l, v2, u, max]) => (
              <div className="nl-row" key={l}>
                <span>{l}</span>
                <div className="nl-bar"><div style={{ width: pct(v2, max) + "%" }} className={l === "Protein" ? "fill good" : pct(v2, max) > 70 ? "fill bad" : "fill"} /></div>
                <b>{v2} {u}</b>
              </div>))}
        </div>

        {(pros.length > 0 || cons.length > 0) && (
          <div className="pros-cons">
            {pros.map(p => <div key={p} className="pc pro">✓ {p}</div>)}
            {cons.map(c => <div key={c} className="pc con">✗ {c}</div>)}
          </div>
        )}

        <div className="ask-box">
          <div className="ask-chips">
            <button className="c-chip" onClick={() => ask("Is this healthy for me?")}>Healthy for me?</button>
            <button className="c-chip" onClick={() => ask("Is this safe with a peanut allergy?")}>Peanut allergy?</button>
            <button className="c-chip" onClick={getSwap}>Healthier swap</button>
          </div>
          <div className="ask-row">
            <input value={qn} onChange={e => setQn(e.target.value)} onKeyDown={e => e.key === "Enter" && ask()}
              placeholder='Ask AI — e.g. "safe with dairy allergy?"' />
            <button className="btn red" onClick={() => ask()} disabled={asking}>{asking ? "…" : "Ask"}</button>
          </div>
          {answer && <div className="ai-answer">🤖 {answer}</div>}
          {swap && (
            <div className="ai-answer swap-box">
              💡 {swap.message}
              {swap.swap && (
                <div className="swap-item" onClick={() => { close(); nav("/restaurant/" + swap.swap.restaurant_id); }}>
                  <Ph img={swap.swap.img} emoji={swap.swap.emoji} className="mini-ph" />
                  <div><b>{swap.swap.name}</b> · ₹{swap.swap.price}<br /><small>{swap.swap.restaurant_name} · {swap.swap.calories} kcal</small></div>
                </div>
              )}
            </div>
          )}
        </div>

        <button className="btn red wide" onClick={() => { addToCart(item); close(); }}>Add to cart · ₹{item.price}</button>
      </div>
    </div>
  );
}

/* ================= Health profile modal ================= */
export function HealthProfileModal({ close }) {
  const { setUser, user } = useStore();
  const [profiles, setProfiles] = useState({});
  const [hp, setHp] = useState("none");
  const [al, setAl] = useState("");
  useEffect(() => {
    api("/api/profile/health").then(d => { setProfiles(d.profiles); setHp(d.health_profile); setAl(d.allergies); }).catch(() => {});
  }, []);
  const icons = { none: "🍽️", diabetic: "🩸", gym: "💪", weight_loss: "⚖️", heart: "❤️" };
  const save = async () => {
    const r = await api("/api/profile/health", { method: "PUT", body: JSON.stringify({ health_profile: hp, allergies: al }) });
    setUser({ ...user, health_profile: r.health_profile, allergies: r.allergies });
    toast("Health profile saved — advice is now personalized 🧠");
    close();
  };
  return (
    <div className="modal" onClick={e => e.target.classList.contains("modal") && close()}>
      <div className="modal-card">
        <div className="modal-head"><h3>🧠 My health profile</h3><button className="icon-btn" onClick={close}>✕</button></div>
        <p className="hint">Set once — every dish verdict, AI answer and daily target adapts to you.</p>
        <div className="hp-grid">
          {Object.entries(profiles).map(([k, label]) => (
            <button key={k} className={"hp-opt" + (hp === k ? " on" : "")} onClick={() => setHp(k)}>
              <span>{icons[k]}</span>{label}
            </button>))}
        </div>
        <label className="field">Allergies (comma separated)
          <input value={al} onChange={e => setAl(e.target.value)} placeholder="e.g. peanut, dairy, gluten" /></label>
        <button className="btn red wide" onClick={save}>Save profile</button>
      </div>
    </div>
  );
}

/* ================= Daily nutrition tracker (Orders page) ================= */
export function DailyTracker() {
  const [d, setD] = useState(null);
  useEffect(() => { api("/api/health/today").then(setD).catch(() => {}); }, []);
  if (!d || d.orders === 0) return null;
  const pct = Math.min(100, Math.round(d.cal / d.target * 100));
  return (
    <div className="tracker">
      <div className="tr-head">📊 Today's nutrition <small>auto-tracked from {d.orders} order{d.orders > 1 ? "s" : ""} — no logging needed</small></div>
      <div className="tr-bar"><div className={"fill" + (pct > 95 ? " bad" : "")} style={{ width: pct + "%" }} /></div>
      <div className="tr-nums">
        <span><b>{d.cal}</b> / {d.target} kcal</span>
        <span>🥩 {d.protein}g protein</span>
        <span>🍞 {d.carbs}g carbs</span>
        <span>🧈 {d.fat}g fat</span>
        <span>🧂 {d.sodium}mg sodium</span>
      </div>
    </div>
  );
}

/* ================= Price-drop alerts bell (Nav) ================= */
export function AlertsBell() {
  const { user } = useStore();
  const [alerts, setAlerts] = useState([]);
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  useEffect(() => {
    if (!user) { setAlerts([]); return; }
    const load = () => api("/api/alerts").then(setAlerts).catch(() => {});
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [user]);
  if (!user || user.role !== "customer") return null;
  return (
    <div className="bell-wrap">
      <button className="tn-cart" onClick={() => setOpen(o => !o)} title="Price drop alerts">
        🔔 {alerts.length > 0 && <span className="cart-count">{alerts.length}</span>}
      </button>
      {open && (
        <div className="bell-drop">
          <div className="bd-head">Price drop alerts</div>
          {alerts.length === 0 && <p className="empty small">No drops yet. View a dish 3+ times and we'll watch its price for you 👀</p>}
          {alerts.map(a => (
            <div key={a.id} className="bd-row" onClick={() => { setOpen(false); nav("/restaurant/" + a.restaurant_id); }}>
              <Ph img={a.img} emoji={a.emoji} className="mini-ph" />
              <div>
                <b>{a.name}</b> · {a.restaurant_name}
                <div className="bd-price"><s>₹{a.seen_price}</s> → <b className="drop">₹{a.current_price}</b> <span className="save-tag">Save ₹{a.saved}</span></div>
              </div>
            </div>))}
        </div>
      )}
    </div>
  );
}
