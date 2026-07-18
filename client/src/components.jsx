import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, toast } from "./api";
import { useStore } from "./store.jsx";
import { AlertsBell } from "./health.jsx";
import { TipPicker } from "./extras.jsx";


/* ---------------- Brand logo ---------------- */
export function Logo({ dark = false, size = "" }) {
  return (
    <span className={"logo " + (dark ? "dark " : "") + size}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 6c3 4 2 8-1 10-.5-3-2-5-5-6 3-1 5-2 6-4z" fill="#E23744" />
        <circle cx="32" cy="24" r="9" fill="#FFB703" />
        <path d="M18 30a14 14 0 0 0 28 0h-5a9 9 0 0 1-18 0h-5z" fill="#E23744" />
        <path d="M10 40h44a4 4 0 0 1-4 5H14a4 4 0 0 1-4-5z" fill="#E23744" />
        <path d="M22 52h20a3 3 0 0 1-3 4H25a3 3 0 0 1-3-4z" fill="#FFB703" />
      </svg>
      <b>Food</b><i>Nest</i>
    </span>
  );
}

/* ---------------- Toast ---------------- */
export function Toast() {
  const [msg, setMsg] = useState("");
  const [show, setShow] = useState(false);
  useEffect(() => {
    let t;
    const h = (e) => { setMsg(e.detail); setShow(true); clearTimeout(t); t = setTimeout(() => setShow(false), 2400); };
    window.addEventListener("fn-toast", h);
    return () => window.removeEventListener("fn-toast", h);
  }, []);
  return <div className={"toast" + (show ? " show" : "")}>{msg}</div>;
}

/* ---------------- Image with emoji fallback ---------------- */
export function Ph({ img, emoji, className }) {
  const [ok, setOk] = useState(true);
  return <div className={className}>{emoji}{img && ok && <img src={img} alt="" loading="lazy" onError={() => setOk(false)} />}</div>;
}

/* ---------------- Nav ---------------- */
export function Nav() {
  const { user, logout, cart, setCartOpen, geo, detectLocation } = useStore();
  const nav = useNavigate();
  const count = cart.reduce((s, c) => s + c.qty, 0);
  return (
    <nav className="topnav">
      <Link className="tn-brand" to="/"><Logo dark size="logo-nav" /></Link>
      <button className="tn-loc" onClick={detectLocation} title="Update location">
        📍 <span>{geo ? geo.label : "Katpadi, Vellore"}</span>
      </button>
      <div className="tn-links">
        <Link to="/restaurants">Restaurants</Link>
        {user && user.role === "customer" && <Link to="/orders">My orders</Link>}
        {user && user.role === "vendor" && <Link to="/vendor">Vendor dashboard</Link>}
        {user && user.role === "admin" && <Link to="/admin">Admin</Link>}
        {user
          ? <a href="#" onClick={(e) => { e.preventDefault(); logout(); nav("/"); }}>Log out ({user.name.split(" ")[0]})</a>
          : <Link to="/login">Log in</Link>}
        <AlertsBell />
        <button className="tn-cart" onClick={() => setCartOpen(true)}>🛒 <span className="cart-count">{count}</span></button>
      </div>
    </nav>
  );
}

/* ---------------- Cart drawer + checkout ---------------- */
export function CartDrawer() {
  const { cart, changeQty, totals, cartOpen, setCartOpen, user } = useStore();
  const [checkout, setCheckout] = useState(false);
  const nav = useNavigate();
  const go = () => {
    if (!cart.length) return toast("Cart is empty — add something first");
    if (!user) { setCartOpen(false); nav("/login"); return; }
    setCartOpen(false); setCheckout(true);
  };
  return (
    <>
      <aside className={"drawer" + (cartOpen ? " open" : "")}>
        <div className="drawer-head"><h3>Cart</h3><button className="icon-btn" onClick={() => setCartOpen(false)}>✕</button></div>
        <div className="drawer-body">
          {cart.length === 0 && <p className="empty">Your cart is empty.<br />Good food is one tap away 🍽️</p>}
          {cart.map(c => (
            <div className="cart-row" key={c.itemId}>
              <Ph img={c.img} emoji={c.emoji} className="ph" />
              <span className="n">{c.name}<small>₹{c.price}</small></span>
              <span className="qty">
                <button onClick={() => changeQty(c.itemId, -1)}>−</button><b>{c.qty}</b>
                <button onClick={() => changeQty(c.itemId, 1)}>+</button>
              </span>
            </div>
          ))}
        </div>
        <div className="drawer-foot">
          <div className="totals">
            <div><span>Item total</span><span>₹{totals.sub}</span></div>
            {totals.disc > 0 && <div className="disc"><span>Coupon</span><span>− ₹{totals.disc}</span></div>}
            <div><span>Delivery fee</span><span>{totals.fee === 0 && totals.sub > 0 ? "FREE" : "₹" + totals.fee}</span></div>
            <div className="grand"><span>To pay</span><span>₹{totals.grand}</span></div>
          </div>
          <button className="btn red wide" onClick={go}>Proceed to checkout</button>
        </div>
      </aside>
      {cartOpen && <div className="scrim" onClick={() => setCartOpen(false)} />}
      {checkout && <CheckoutModal close={() => setCheckout(false)} />}
    </>
  );
}

function CheckoutModal({ close }) {
  const { cart, setCart, totals, coupon, setCoupon, user, setUser } = useStore();
  const nav = useNavigate();
  const [couponInput, setCouponInput] = useState(coupon?.code || "");
  const [couponMsg, setCouponMsg] = useState("");
  const [coupons, setCoupons] = useState([]);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpHint, setOtpHint] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [tip, setTip] = useState(0);
  const verified = user?.phone_verified;

  useEffect(() => { api("/api/coupons").then(setCoupons).catch(() => {}); }, []);

  const applyCoupon = async (code) => {
    code = (code || couponInput).trim().toUpperCase();
    if (!code) return;
    setCouponInput(code);
    try {
      const r = await api("/api/coupons/preview", { method: "POST", body: JSON.stringify({ code, subtotal: totals.sub }) });
      setCoupon({ code, discount: r.discount });
      setCouponMsg(`✔ ${code} applied — you saved ₹${r.discount}!`);
    } catch (e) { setCoupon(null); setCouponMsg(e.message); }
  };

  const sendOtp = async () => {
    setErr("");
    try {
      const r = await api("/api/otp/send", { method: "POST", body: JSON.stringify({ phone }) });
      setOtpSent(true);
      setOtpHint(`Demo mode — your OTP is ${r.demoOtp} (in production this arrives by SMS)`);
    } catch (e) { setErr(e.message); }
  };
  const verifyOtp = async () => {
    setErr("");
    try {
      const r = await api("/api/otp/verify", { method: "POST", body: JSON.stringify({ otp }) });
      setUser({ ...user, phone_verified: true, phone: r.phone });
      toast("Phone verified ✅");
    } catch (e) { setErr(e.message); }
  };

  const placeOrder = async (payment) => {
    const order = await api("/api/orders", {
      method: "POST",
      body: JSON.stringify({ items: cart.map(c => ({ itemId: c.itemId, qty: c.qty })), coupon: coupon?.code, tip, payment }),
    });
    setCart([]); setCoupon(null); close();
    toast(`Order #${order.id} placed 🎉`);
    nav("/orders");
  };

  const pay = async () => {
    setErr(""); setBusy(true);
    try {
      const init = await api("/api/payments/create-order", {
        method: "POST",
        body: JSON.stringify({ items: cart.map(c => ({ itemId: c.itemId, qty: c.qty })), coupon: coupon?.code, tip }),
      });
      if (init.demo) { await placeOrder(null); return; } // no Razorpay keys → demo gateway
      const rzp = new window.Razorpay({
        key: init.keyId, order_id: init.orderId, amount: init.amount, currency: init.currency,
        name: "FoodNest", description: "Food order", theme: { color: "#E23744" },
        prefill: { name: user.name, email: user.email, contact: user.phone || "" },
        handler: (resp) => placeOrder(resp).catch(e => setErr(e.message)),
        modal: { ondismiss: () => setBusy(false) },
      });
      rzp.on("payment.failed", (r) => setErr(r.error?.description || "Payment failed — try again."));
      rzp.open();
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="modal" onClick={(e) => e.target.classList.contains("modal") && close()}>
      <div className="modal-card">
        <div className="modal-head"><h3>Checkout</h3><button className="icon-btn" onClick={close}>✕</button></div>

        {!verified ? (
          <div className="otp-block">
            <div className="otp-title">📲 Verify your phone to continue</div>
            <div className="otp-row">
              <input value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="10-digit mobile number" />
              <button className="btn red" onClick={sendOtp}>Send OTP</button>
            </div>
            {otpSent && (
              <div className="otp-row">
                <input value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Enter 6-digit OTP" />
                <button className="btn red" onClick={verifyOtp}>Verify</button>
              </div>
            )}
            {otpHint && <p className="hint">{otpHint}</p>}
          </div>
        ) : (
          <div className="otp-verified">✅ Phone verified: <b>+91 {user.phone}</b></div>
        )}

        <div className="coupon-row">
          <input value={couponInput} onChange={e => setCouponInput(e.target.value.toUpperCase())} placeholder="Enter coupon code" />
          <button className="coupon-btn" onClick={() => applyCoupon()}>APPLY</button>
        </div>
        {couponMsg && <div className={"coupon-msg " + (coupon ? "ok" : "err")}>{couponMsg}</div>}
        <div className="coupon-chips">
          {coupons.map(c => <button key={c.code} className="c-chip" title={c.description} onClick={() => applyCoupon(c.code)}>{c.code}</button>)}
        </div>

        <TipPicker tip={tip} setTip={setTip} />

        <div className="pay-summary">
          {cart.map(c => <div key={c.itemId}><span>{c.qty} × {c.name}</span><span>₹{c.price * c.qty}</span></div>)}
          {totals.disc > 0 && <div className="disc"><span>Coupon {coupon.code}</span><span>− ₹{totals.disc}</span></div>}
          <div><span>Delivery</span><span>₹{totals.fee}</span></div>
          {tip > 0 && <div className="tip-line"><span>Rider tip 💛</span><span>₹{tip}</span></div>}
          <div className="g"><span>To pay</span><span>₹{totals.grand + tip}</span></div>
        </div>

        <button className="btn red wide" disabled={!verified || busy} onClick={pay}>
          {busy ? "Processing…" : `Pay ₹${totals.grand + tip} with Razorpay`}
        </button>
        <p className="hint">Test card: 4111 1111 1111 1111 · any future expiry · any CVV. Or UPI: success@razorpay</p>
        {err && <p className="form-error">{err}</p>}
      </div>
    </div>
  );
}

/* ---------------- Chatbot ---------------- */
export function Chatbot() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState([]);
  const [chips, setChips] = useState([]);
  const [input, setInput] = useState("");
  const bodyRef = useRef();
  useEffect(() => { bodyRef.current && (bodyRef.current.scrollTop = bodyRef.current.scrollHeight); }, [msgs]);
  useEffect(() => {
    if (open && msgs.length === 0) {
      setMsgs([{ who: "bot", text: "Hi! 👋 I'm the FoodNest assistant. Ask me about orders, coupons, restaurants, delivery or payments." }]);
      setChips(["Track my order", "Show offers", "Delivery time"]);
    }
  }, [open]);
  const send = async (text) => {
    const msg = (text || input).trim();
    if (!msg) return;
    setMsgs(m => [...m, { who: "me", text: msg }, { who: "bot", text: "…", typing: true }]);
    setInput(""); setChips([]);
    try {
      const r = await api("/api/chat", { method: "POST", body: JSON.stringify({ message: msg }) });
      setMsgs(m => [...m.filter(x => !x.typing), { who: "bot", text: r.reply }]);
      setChips(r.chips || []);
    } catch {
      setMsgs(m => [...m.filter(x => !x.typing), { who: "bot", text: "Hmm, I hit a snag. Try again." }]);
    }
  };
  return (
    <>
      <button className={"chat-fab" + (open ? " hide" : "")} onClick={() => setOpen(true)} aria-label="Chat with FoodNest assistant">
        💬<span className="chat-ping" />
      </button>
      {open && (
        <div className="chat-panel">
          <div className="chat-head">
            <div className="chat-avatar">🤖</div>
            <div><b>FoodNest Assistant</b><small>Online · replies instantly</small></div>
            <button className="icon-btn chat-close" onClick={() => setOpen(false)}>✕</button>
          </div>
          <div className="chat-body" ref={bodyRef}>
            {msgs.map((m, i) => <div key={i} className={"msg " + m.who + (m.typing ? " typing" : "")}>{m.text}</div>)}
          </div>
          <div className="chat-chips">{chips.map(c => <button key={c} className="c-chip" onClick={() => send(c)}>{c}</button>)}</div>
          <div className="chat-input">
            <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === "Enter" && send()} placeholder="Ask me anything…" />
            <button onClick={() => send()}>➤</button>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- Footer ---------------- */
export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="f-grid">
          <div className="f-col f-about">
            <Logo size="logo-foot" />
            <p>Discover the best food & drinks around you. Order from your favourite restaurants and track every step to your doorstep.</p>
          </div>
          <div className="f-col">
            <h5>Company</h5>
            <Link to="/">About us</Link><Link to="/restaurants">Restaurants</Link><a href="#">Careers</a><a href="#">Blog</a>
          </div>
          <div className="f-col">
            <h5>For you</h5>
            <Link to="/orders">Track order</Link><a href="#">Offers</a><a href="#">Help & support</a><a href="#">Privacy policy</a>
          </div>
          <div className="f-col">
            <h5>Follow us</h5>
            <div className="socials">
              <a href="https://instagram.com" target="_blank" rel="noopener" aria-label="Instagram"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 2.2c3.2 0 3.6 0 4.9.1 1.2.1 1.8.2 2.2.4.6.2 1 .5 1.4.9.4.4.7.8.9 1.4.2.4.4 1 .4 2.2.1 1.3.1 1.7.1 4.9s0 3.6-.1 4.9c-.1 1.2-.2 1.8-.4 2.2-.2.6-.5 1-.9 1.4-.4.4-.8.7-1.4.9-.4.2-1 .4-2.2.4-1.3.1-1.7.1-4.9.1s-3.6 0-4.9-.1c-1.2-.1-1.8-.2-2.2-.4-.6-.2-1-.5-1.4-.9-.4-.4-.7-.8-.9-1.4-.2-.4-.4-1-.4-2.2C2.2 15.6 2.2 15.2 2.2 12s0-3.6.1-4.9c.1-1.2.2-1.8.4-2.2.2-.6.5-1 .9-1.4.4-.4.8-.7 1.4-.9.4-.2 1-.4 2.2-.4C8.4 2.2 8.8 2.2 12 2.2m0 1.8c-3.1 0-3.5 0-4.8.1-1.1.1-1.5.2-1.7.3-.4.2-.7.4-1 .7-.3.3-.5.6-.7 1-.1.2-.2.6-.3 1.7-.1 1.3-.1 1.7-.1 4.8s0 3.5.1 4.8c.1 1.1.2 1.5.3 1.7.2.4.4.7.7 1 .3.3.6.5 1 .7.2.1.6.2 1.7.3 1.3.1 1.7.1 4.8.1s3.5 0 4.8-.1c1.1-.1 1.5-.2 1.7-.3.4-.2.7-.4 1-.7.3-.3.5-.6.7-1 .1-.2.2-.6.3-1.7.1-1.3.1-1.7.1-4.8s0-3.5-.1-4.8c-.1-1.1-.2-1.5-.3-1.7-.2-.4-.4-.7-.7-1-.3-.3-.6-.5-1-.7-.2-.1-.6-.2-1.7-.3-1.3-.1-1.7-.1-4.8-.1zm0 3.1a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 1.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4zm5.2-2.9a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2z"/></svg></a>
              <a href="https://x.com" target="_blank" rel="noopener" aria-label="X"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M18.9 2H22l-6.9 7.9L23.2 22h-6.4l-5-6.6L6 22H2.9l7.4-8.4L1.5 2H8l4.5 6 5.4-6zm-1.1 18.1h1.8L7.1 3.8H5.2l12.6 16.3z"/></svg></a>
              <a href="https://facebook.com" target="_blank" rel="noopener" aria-label="Facebook"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.4h-1.2c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.4v7A10 10 0 0 0 22 12z"/></svg></a>
              <a href="https://linkedin.com" target="_blank" rel="noopener" aria-label="LinkedIn"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M20.4 20.4h-3.6v-5.6c0-1.3 0-3-1.9-3s-2.1 1.4-2.1 2.9v5.7H9.3V9h3.4v1.6h.1c.5-.9 1.6-1.9 3.4-1.9 3.6 0 4.3 2.4 4.3 5.5v6.2zM5.3 7.4a2.1 2.1 0 1 1 0-4.2 2.1 2.1 0 0 1 0 4.2zM7.1 20.4H3.5V9h3.6v11.4z"/></svg></a>
              <a href="https://youtube.com" target="_blank" rel="noopener" aria-label="YouTube"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.2C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.2c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.2A31.6 31.6 0 0 0 24 12a31.6 31.6 0 0 0-.5-5.8zM9.5 15.6V8.4L15.8 12l-6.3 3.6z"/></svg></a>
            </div>
            <p className="f-mail">support@foodnest.app</p>
          </div>
        </div>
        <div className="f-bottom">
          <span>© 2026 FoodNest. All rights reserved.</span>
          <span>Made with ❤️ for good food</span>
        </div>
      </div>
    </footer>
  );
}
