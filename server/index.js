/* ============================================================
   FoodNest · server/index.js
   Express + PostgreSQL + JWT + Razorpay(test) + Cloudinary
   Roles: customer · vendor · admin
   Env vars:
     DATABASE_URL          Postgres connection string (Neon/Supabase)
     JWT_SECRET            any long random string
     RAZORPAY_KEY_ID       rzp_test_...          (optional → demo mode)
     RAZORPAY_KEY_SECRET   ...                   (optional → demo mode)
     CLOUDINARY_URL        cloudinary://key:secret@cloud   (optional)
     PORT                  set by host (Render)
   ============================================================ */
    const path = require("path");

require("dotenv").config({
  path: path.join(__dirname, ".env"),
});
const express = require("express");
const cors = require("cors");
// const path = require("path");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const multer = require("multer");
const { q, init, estimateNutrition } = require("./db");

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";
const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

/* ---------- Razorpay (test mode) — falls back to demo gateway without keys ---------- */
let razorpay = null;
if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
  const Razorpay = require("razorpay");
  razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
  console.log("[pay] Razorpay test mode active");
} else {
  console.log("[pay] No Razorpay keys — running simulated demo gateway");
}

/* ---------- Cloudinary (optional) ---------- */
let cloudinary = null;
if (process.env.CLOUDINARY_URL) {
  cloudinary = require("cloudinary").v2;
  console.log("[img] Cloudinary uploads enabled");
}
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

/* ---------- Auth helpers ---------- */
const sign = (u) => jwt.sign({ id: u.id, role: u.role, name: u.name }, JWT_SECRET, { expiresIn: "7d" });
async function auth(req, res, next) {
  try {
    const token = (req.headers.authorization || "").replace("Bearer ", "");
    const payload = jwt.verify(token, JWT_SECRET);
    const { rows } = await q("SELECT id,name,email,role,phone,phone_verified,health_profile,allergies FROM users WHERE id=$1", [payload.id]);
    if (!rows[0]) throw new Error();
    req.user = rows[0];
    next();
  } catch { res.status(401).json({ error: "Please log in first." }); }
}
const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: "Not allowed for your account type." });

/* ============================================================
   AUTH — JWT signup/login (role: customer or vendor)
   ============================================================ */
app.post("/api/auth/register", async (req, res) => {
  const { name, email, password, role } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: "Name, email and password are required." });
  if (password.length < 6) return res.status(400).json({ error: "Password must be at least 6 characters." });
  const r = role === "vendor" ? "vendor" : "customer";
  try {
    const { rows } = await q(
      "INSERT INTO users (name,email,password,role) VALUES ($1,$2,$3,$4) RETURNING id,name,email,role,phone,phone_verified",
      [name.trim(), email.toLowerCase().trim(), bcrypt.hashSync(password, 10), r]);
    res.json({ token: sign(rows[0]), user: rows[0] });
  } catch (e) {
    if (e.code === "23505") return res.status(409).json({ error: "An account with this email already exists." });
    throw e;
  }
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  const { rows } = await q("SELECT * FROM users WHERE email=$1", [(email || "").toLowerCase().trim()]);
  const u = rows[0];
  if (!u || !bcrypt.compareSync(password || "", u.password))
    return res.status(401).json({ error: "Invalid email or password." });
  delete u.password;
  res.json({ token: sign(u), user: u });
});

app.get("/api/auth/me", auth, (req, res) => res.json({ user: req.user }));

/* ============================================================
   RESTAURANTS + MENU — public reads, vendor/admin CRUD
   ============================================================ */
app.get("/api/restaurants", async (req, res) => {
  const { rows } = await q("SELECT * FROM restaurants WHERE is_open=TRUE ORDER BY rating DESC");
  res.json(rows);
});

app.get("/api/restaurants/:id", async (req, res) => {
  const { rows } = await q("SELECT * FROM restaurants WHERE id=$1", [+req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: "Restaurant not found." });
  const menu = await q("SELECT * FROM menu_items WHERE restaurant_id=$1 ORDER BY id", [+req.params.id]);
  res.json({ ...rows[0], menu: menu.rows });
});

app.get("/api/search", async (req, res) => {
  const s = `%${(req.query.q || "").trim()}%`;
  if (s === "%%") return res.json({ restaurants: [], dishes: [] });
  const rs = await q("SELECT * FROM restaurants WHERE (name ILIKE $1 OR cuisine ILIKE $1) AND is_open=TRUE LIMIT 6", [s]);
  const ds = await q(
    `SELECT m.*, r.name AS restaurant_name FROM menu_items m
     JOIN restaurants r ON r.id=m.restaurant_id
     WHERE m.name ILIKE $1 AND m.available=TRUE LIMIT 8`, [s]);
  res.json({ restaurants: rs.rows, dishes: ds.rows });
});

/* -- vendor: own restaurants CRUD -- */
app.get("/api/vendor/restaurants", auth, requireRole("vendor", "admin"), async (req, res) => {
  const { rows } = await q(
    req.user.role === "admin" ? "SELECT * FROM restaurants ORDER BY id" : "SELECT * FROM restaurants WHERE owner_id=$1 ORDER BY id",
    req.user.role === "admin" ? [] : [req.user.id]);
  res.json(rows);
});

app.post("/api/restaurants", auth, requireRole("vendor", "admin"), async (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.cuisine) return res.status(400).json({ error: "Name and cuisine are required." });
  const { rows } = await q(
    `INSERT INTO restaurants (owner_id,name,cuisine,tagline,emoji,img,eta,price_for_two,offer,lat,lng)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [req.user.id, b.name, b.cuisine, b.tagline || "", b.emoji || "🍽️", b.img || "", b.eta || "25-35 min",
     +b.price_for_two || 400, b.offer || "", b.lat || null, b.lng || null]);
  res.json(rows[0]);
});

async function ownRestaurant(req, res, next) {
  const { rows } = await q("SELECT * FROM restaurants WHERE id=$1", [+req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: "Restaurant not found." });
  if (req.user.role !== "admin" && rows[0].owner_id !== req.user.id)
    return res.status(403).json({ error: "You don't own this restaurant." });
  req.restaurant = rows[0];
  next();
}

app.put("/api/restaurants/:id", auth, requireRole("vendor", "admin"), ownRestaurant, async (req, res) => {
  const b = req.body || {};
  const { rows } = await q(
    `UPDATE restaurants SET name=COALESCE($2,name), cuisine=COALESCE($3,cuisine), tagline=COALESCE($4,tagline),
      img=COALESCE($5,img), eta=COALESCE($6,eta), price_for_two=COALESCE($7,price_for_two),
      offer=COALESCE($8,offer), is_open=COALESCE($9,is_open), emoji=COALESCE($10,emoji) WHERE id=$1 RETURNING *`,
    [+req.params.id, b.name, b.cuisine, b.tagline, b.img, b.eta, b.price_for_two, b.offer, b.is_open, b.emoji]);
  res.json(rows[0]);
});

app.delete("/api/restaurants/:id", auth, requireRole("vendor", "admin"), ownRestaurant, async (req, res) => {
  await q("DELETE FROM restaurants WHERE id=$1", [+req.params.id]);
  res.json({ deleted: true });
});

/* -- menu items CRUD (vendor owns parent restaurant) -- */
app.post("/api/restaurants/:id/menu", auth, requireRole("vendor", "admin"), ownRestaurant, async (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.price) return res.status(400).json({ error: "Item name and price are required." });
  const n = estimateNutrition(b.name);
  const { rows } = await q(
    "INSERT INTO menu_items (restaurant_id,name,description,price,veg,emoji,img,calories,protein,carbs,fat,sodium) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *",
    [+req.params.id, b.name, b.description || "", +b.price, b.veg !== false, b.emoji || "🍲", b.img || "", n.cal, n.p, n.c, n.f, n.na]);
  res.json(rows[0]);
});

app.put("/api/menu/:itemId", auth, requireRole("vendor", "admin"), async (req, res) => {
  const it = await q("SELECT m.*, r.owner_id FROM menu_items m JOIN restaurants r ON r.id=m.restaurant_id WHERE m.id=$1", [+req.params.itemId]);
  if (!it.rows[0]) return res.status(404).json({ error: "Item not found." });
  if (req.user.role !== "admin" && it.rows[0].owner_id !== req.user.id)
    return res.status(403).json({ error: "You don't own this item." });
  const b = req.body || {};
  const { rows } = await q(
    `UPDATE menu_items SET name=COALESCE($2,name), description=COALESCE($3,description), price=COALESCE($4,price),
     veg=COALESCE($5,veg), img=COALESCE($6,img), available=COALESCE($7,available), emoji=COALESCE($8,emoji)
     WHERE id=$1 RETURNING *`,
    [+req.params.itemId, b.name, b.description, b.price, b.veg, b.img, b.available, b.emoji]);
  res.json(rows[0]);
});

app.delete("/api/menu/:itemId", auth, requireRole("vendor", "admin"), async (req, res) => {
  const it = await q("SELECT m.id, r.owner_id FROM menu_items m JOIN restaurants r ON r.id=m.restaurant_id WHERE m.id=$1", [+req.params.itemId]);
  if (!it.rows[0]) return res.status(404).json({ error: "Item not found." });
  if (req.user.role !== "admin" && it.rows[0].owner_id !== req.user.id)
    return res.status(403).json({ error: "You don't own this item." });
  await q("DELETE FROM menu_items WHERE id=$1", [+req.params.itemId]);
  res.json({ deleted: true });
});

/* ============================================================
   IMAGE UPLOAD — Cloudinary
   ============================================================ */
app.post("/api/upload", auth, requireRole("vendor", "admin"), upload.single("image"), async (req, res) => {
  if (!cloudinary) return res.status(503).json({ error: "Image upload not configured. Set CLOUDINARY_URL, or paste an image URL instead." });
  if (!req.file) return res.status(400).json({ error: "No image file received." });
  const b64 = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
  const result = await cloudinary.uploader.upload(b64, { folder: "foodnest" });
  res.json({ url: result.secure_url });
});

/* ============================================================
   COUPONS + OTP
   ============================================================ */
async function couponDiscount(code, subtotal) {
  const { rows } = await q("SELECT * FROM coupons WHERE code=$1 AND active=TRUE", [(code || "").toUpperCase().trim()]);
  const c = rows[0];
  if (!c) return { error: "Invalid coupon code." };
  if (subtotal < c.min_order) return { error: `This coupon needs a minimum order of ₹${c.min_order}.` };
  const discount = c.type === "pct" ? Math.min(Math.round(subtotal * c.val / 100), c.cap) : c.val;
  return { discount, desc: c.description };
}
app.get("/api/coupons", async (req, res) => {
  const { rows } = await q("SELECT code, description FROM coupons WHERE active=TRUE");
  res.json(rows);
});
app.post("/api/coupons/preview", async (req, res) => {
  const r = await couponDiscount(req.body.code, +req.body.subtotal || 0);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json(r);
});

const otps = new Map();
app.post("/api/otp/send", auth, (req, res) => {
  const phone = String((req.body || {}).phone || "").replace(/\D/g, "");
  if (phone.length !== 10) return res.status(400).json({ error: "Enter a valid 10-digit phone number." });
  const code = String(Math.floor(100000 + Math.random() * 900000));
  otps.set(req.user.id, { phone, code, exp: Date.now() + 5 * 60 * 1000 });
  console.log(`[OTP] ${phone} → ${code}`);
  res.json({ sent: true, demoOtp: code, message: "OTP generated (demo mode — shown on screen)." });
});
app.post("/api/otp/verify", auth, async (req, res) => {
  const rec = otps.get(req.user.id);
  if (!rec) return res.status(400).json({ error: "Request an OTP first." });
  if (Date.now() > rec.exp) { otps.delete(req.user.id); return res.status(400).json({ error: "OTP expired — request a new one." }); }
  if (String((req.body || {}).otp || "").trim() !== rec.code) return res.status(400).json({ error: "Incorrect OTP." });
  await q("UPDATE users SET phone=$1, phone_verified=TRUE WHERE id=$2", [rec.phone, req.user.id]);
  otps.delete(req.user.id);
  res.json({ verified: true, phone: rec.phone });
});

/* ============================================================
   PAYMENTS — Razorpay order create + signature verify
   ============================================================ */
async function computeCart(items, couponCode, tip = 0) {
  if (!Array.isArray(items) || !items.length) throw { status: 400, msg: "Your cart is empty." };
  let subtotal = 0, restaurantId = null;
  const resolved = [];
  for (const it of items) {
    const { rows } = await q("SELECT * FROM menu_items WHERE id=$1 AND available=TRUE", [+it.itemId]);
    if (!rows[0]) throw { status: 400, msg: `Item ${it.itemId} is unavailable.` };
    const qty = Math.max(1, Math.min(20, it.qty | 0));
    subtotal += rows[0].price * qty;
    restaurantId = rows[0].restaurant_id;
    resolved.push({ menu_item_id: rows[0].id, name: rows[0].name, price: rows[0].price, qty });
  }
  let discount = 0;
  if (couponCode) {
    const r = await couponDiscount(couponCode, subtotal);
    if (r.error) throw { status: 400, msg: r.error };
    discount = r.discount;
  }
  const deliveryFee = subtotal >= 500 ? 0 : 39;
  const riderTip = Math.max(0, Math.min(200, tip | 0));
  return { resolved, restaurantId, subtotal, discount, deliveryFee, tip: riderTip,
           total: subtotal - discount + deliveryFee + riderTip };
}

app.post("/api/payments/create-order", auth, async (req, res) => {
  try {
    if (!req.user.phone_verified) return res.status(403).json({ error: "Please verify your phone number first." });
    const c = await computeCart(req.body.items, req.body.coupon, req.body.tip);
    if (!razorpay) return res.json({ demo: true, amount: c.total * 100, currency: "INR" });
    const order = await razorpay.orders.create({ amount: c.total * 100, currency: "INR", receipt: "fn_" + Date.now() });
    res.json({ demo: false, keyId: process.env.RAZORPAY_KEY_ID, orderId: order.id, amount: order.amount, currency: "INR" });
  } catch (e) { res.status(e.status || 500).json({ error: e.msg || "Could not start payment." }); }
});

app.post("/api/orders", auth, async (req, res) => {
  try {
    if (!req.user.phone_verified) return res.status(403).json({ error: "Please verify your phone number first." });
    const { items, coupon, payment, tip } = req.body || {};
    const c = await computeCart(items, coupon, tip);

    let paymentId = null, method = "Demo";
    if (razorpay) {
      // verify Razorpay signature
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = payment || {};
      const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
        .update(razorpay_order_id + "|" + razorpay_payment_id).digest("hex");
      if (expected !== razorpay_signature)
        return res.status(402).json({ error: "Payment verification failed." });
      paymentId = razorpay_payment_id;
      method = "Razorpay";
    }

    const timeline = JSON.stringify([{ status: "Order Placed", at: new Date().toISOString() }]);
    const { rows } = await q(
      `INSERT INTO orders (user_id,restaurant_id,subtotal,discount,coupon,delivery_fee,tip,total,payment_method,payment_id,timeline)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [req.user.id, c.restaurantId, c.subtotal, c.discount, coupon ? coupon.toUpperCase() : null,
       c.deliveryFee, c.tip, c.total, method, paymentId, timeline]);
    const order = rows[0];
    for (const it of c.resolved)
      await q("INSERT INTO order_items (order_id,menu_item_id,name,price,qty) VALUES ($1,$2,$3,$4,$5)",
        [order.id, it.menu_item_id, it.name, it.price, it.qty]);
    res.json(await hydrateOrder(order));
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.msg });
    console.error(e);
    res.status(500).json({ error: "Could not place order." });
  }
});

/* ============================================================
   ORDERS — customer reads, vendor status updates, tracking
   ============================================================ */
async function hydrateOrder(o) {
  const items = await q("SELECT name,price,qty FROM order_items WHERE order_id=$1", [o.id]);
  const rest = o.restaurant_id ? await q("SELECT name,emoji FROM restaurants WHERE id=$1", [o.restaurant_id]) : { rows: [] };
  return { ...o, items: items.rows, restaurantName: rest.rows[0]?.name || "Restaurant", restaurantEmoji: rest.rows[0]?.emoji || "🍽️" };
}

app.get("/api/orders", auth, async (req, res) => {
  const { rows } = await q("SELECT * FROM orders WHERE user_id=$1 ORDER BY id DESC LIMIT 30", [req.user.id]);
  res.json(await Promise.all(rows.map(hydrateOrder)));
});

app.get("/api/orders/:id", auth, async (req, res) => {
  const { rows } = await q("SELECT * FROM orders WHERE id=$1", [+req.params.id]);
  const o = rows[0];
  if (!o) return res.status(404).json({ error: "Order not found." });
  if (o.user_id !== req.user.id && req.user.role === "customer")
    return res.status(403).json({ error: "Not your order." });
  res.json(await hydrateOrder(o));
});

/* vendor: incoming orders for own restaurants + status update */
const STATUSES = ["Order Placed", "Preparing", "Out for Delivery", "Delivered", "Cancelled"];
app.get("/api/vendor/orders", auth, requireRole("vendor", "admin"), async (req, res) => {
  const { rows } = await q(
    req.user.role === "admin"
      ? "SELECT o.* FROM orders o ORDER BY o.id DESC LIMIT 50"
      : `SELECT o.* FROM orders o JOIN restaurants r ON r.id=o.restaurant_id WHERE r.owner_id=$1 ORDER BY o.id DESC LIMIT 50`,
    req.user.role === "admin" ? [] : [req.user.id]);
  const hydrated = await Promise.all(rows.map(hydrateOrder));
  // attach customer name
  for (const o of hydrated) {
    const u = await q("SELECT name FROM users WHERE id=$1", [o.user_id]);
    o.customerName = u.rows[0]?.name || "Customer";
  }
  res.json(hydrated);
});

app.put("/api/orders/:id/status", auth, requireRole("vendor", "admin"), async (req, res) => {
  const { status } = req.body || {};
  if (!STATUSES.includes(status)) return res.status(400).json({ error: "Invalid status." });
  const o = await q(
    `SELECT o.*, r.owner_id FROM orders o LEFT JOIN restaurants r ON r.id=o.restaurant_id WHERE o.id=$1`, [+req.params.id]);
  if (!o.rows[0]) return res.status(404).json({ error: "Order not found." });
  if (req.user.role !== "admin" && o.rows[0].owner_id !== req.user.id)
    return res.status(403).json({ error: "Not your restaurant's order." });
  const timeline = [...o.rows[0].timeline, { status, at: new Date().toISOString() }];
  const { rows } = await q("UPDATE orders SET status=$2, timeline=$3 WHERE id=$1 RETURNING *",
    [+req.params.id, status, JSON.stringify(timeline)]);
  res.json(await hydrateOrder(rows[0]));
});

/* ============================================================
   ADMIN — stats, users
   ============================================================ */
app.get("/api/admin/stats", auth, requireRole("admin"), async (req, res) => {
  const [orders, revenue, customers, vendors, restaurants, active] = await Promise.all([
    q("SELECT COUNT(*)::int n FROM orders"),
    q("SELECT COALESCE(SUM(total),0)::int n FROM orders WHERE status <> 'Cancelled'"),
    q("SELECT COUNT(*)::int n FROM users WHERE role='customer'"),
    q("SELECT COUNT(*)::int n FROM users WHERE role='vendor'"),
    q("SELECT COUNT(*)::int n FROM restaurants"),
    q("SELECT COUNT(*)::int n FROM orders WHERE status NOT IN ('Delivered','Cancelled')"),
  ]);
  const recent = await q("SELECT * FROM orders ORDER BY id DESC LIMIT 50");
  const hydrated = await Promise.all(recent.rows.map(hydrateOrder));
  for (const o of hydrated) {
    const u = await q("SELECT name FROM users WHERE id=$1", [o.user_id]);
    o.customerName = u.rows[0]?.name || "Customer";
  }
  res.json({
    totalOrders: orders.rows[0].n, revenue: revenue.rows[0].n, customers: customers.rows[0].n,
    vendors: vendors.rows[0].n, restaurants: restaurants.rows[0].n, activeOrders: active.rows[0].n,
    orders: hydrated,
  });
});

app.get("/api/admin/users", auth, requireRole("admin"), async (req, res) => {
  const { rows } = await q("SELECT id,name,email,role,phone_verified,created_at FROM users ORDER BY id DESC LIMIT 100");
  res.json(rows);
});

/* ============================================================
   CHATBOT (rule-based assistant, reads live DB)
   ============================================================ */
app.post("/api/chat", async (req, res) => {
  let user = null;
  try { user = jwt.verify((req.headers.authorization || "").replace("Bearer ", ""), JWT_SECRET); } catch {}
  const msg = String((req.body || {}).message || "").toLowerCase();
  const reply = (text, chips = []) => res.json({ reply: text, chips });

  if (/^(hi|hello|hey|namaste)\b/.test(msg))
    return reply(`Hi${user ? " " + user.name.split(" ")[0] : ""}! 👋 I'm the FoodNest assistant. Ask me about orders, offers, restaurants or payments.`,
      ["Track my order", "Show offers", "Delivery time"]);
  if (msg.includes("track") || msg.includes("status")) {
    if (!user) return reply("Log in first and I'll look up your latest order.", ["Show offers"]);
    const { rows } = await q("SELECT * FROM orders WHERE user_id=$1 ORDER BY id DESC LIMIT 1", [user.id]);
    if (!rows[0]) return reply("No orders yet — want to see what's cooking?", ["Show offers"]);
    return reply(`Your latest order #${rows[0].id} is: ${rows[0].status}. Total ₹${rows[0].total}.`, ["Show offers"]);
  }
  if (msg.includes("coupon") || msg.includes("offer") || msg.includes("discount")) {
    const { rows } = await q("SELECT code, description FROM coupons WHERE active=TRUE");
    return reply("Active coupons:\n" + rows.map(c => `• ${c.code} — ${c.description}`).join("\n"), ["Track my order"]);
  }
  if (msg.includes("restaurant") || msg.includes("food") || msg.includes("menu")) {
    const { rows } = await q("SELECT emoji,name FROM restaurants WHERE is_open=TRUE LIMIT 10");
    return reply("Open now: " + rows.map(r => `${r.emoji} ${r.name}`).join(", "), ["Show offers"]);
  }
  if (msg.includes("delivery")) return reply("Delivery is 15–40 min. Fee ₹39, FREE above ₹500!", ["Show offers"]);
  if (msg.includes("pay")) return reply("We use Razorpay (test mode): cards, UPI, netbanking, wallets. Test card 4111 1111 1111 1111, any future expiry, any CVV.", []);
  if (msg.includes("thank")) return reply("Anytime! Enjoy your meal 🍽️", []);
  return reply("I can help with order tracking, coupons, restaurants, delivery and payments. What do you need?",
    ["Track my order", "Show offers", "Delivery time"]);
});


/* ============================================================
   HEALTH & NUTRITION INTELLIGENCE
   ============================================================ */
const PROFILES = { none: "No specific goal", diabetic: "Diabetic", gym: "Gym-goer / muscle gain", weight_loss: "Weight loss", heart: "Heart / BP care" };
const ALLERGENS = {
  peanut: /peanut|groundnut/i, nuts: /cashew|almond|pista|walnut|\bnut\b/i,
  dairy: /paneer|cheese|butter|cream|milk|latte|mozzarella|curd|ghee|mayo|shake|lava|velvet|tiramisu|pastry/i,
  gluten: /naan|roti|bread|noodle|pasta|bun|toast|knots|pizza|burger|momo/i,
  egg: /\begg\b|mayo|cake|pastry|tiramisu/i, seafood: /fish|prawn|shrimp|crab/i,
};

function verdictFor(item, profile = "none") {
  const pros = [], cons = [];
  let score = 0;
  if (item.calories <= 250) { score++; pros.push("Light on calories"); }
  if (item.calories >= 500) { score--; cons.push(`High calorie (${item.calories} kcal)`); }
  if (item.protein >= 18) { score++; pros.push(`Good protein (${item.protein} g)`); }
  if (item.sodium >= 900) { score--; cons.push(`High sodium (${item.sodium} mg)`); }
  if (item.fat >= 25) { score--; cons.push(`High fat (${item.fat} g)`); }
  if (item.veg) pros.push("Vegetarian");
  if (profile === "diabetic") {
    if (item.carbs >= 55) { score -= 2; cons.push(`High carbs for diabetics (${item.carbs} g)`); }
    if (/cake|jamun|meetha|tiramisu|shake|pastry|velvet|dessert/i.test(item.name)) { score -= 2; cons.push("Sugary dessert — spikes blood sugar"); }
    if (item.carbs < 35) pros.push("Moderate carbs — diabetic friendly");
  }
  if (profile === "weight_loss") {
    if (item.calories >= 420) { score -= 2; cons.push("Calorie-dense for a cut"); }
    if (item.calories <= 300) { score++; pros.push("Fits a calorie deficit"); }
  }
  if (profile === "gym") {
    if (item.protein >= 20) { score += 2; pros.push("Great for muscle building"); }
    if (item.protein < 8) { score--; cons.push("Low protein for your goal"); }
  }
  if (profile === "heart") {
    if (item.sodium >= 650) { score -= 2; cons.push("Sodium too high for BP care"); }
    if (item.fat >= 20) { score--; cons.push("High fat — watch cholesterol"); }
    if (item.sodium < 450 && item.fat < 15) pros.push("Heart-friendly pick");
  }
  const verdict = score >= 2 ? "good" : score >= 0 ? "okay" : "heavy";
  return { verdict, score, pros: pros.slice(0, 3), cons: cons.slice(0, 3) };
}

/* health profile */
app.get("/api/profile/health", auth, (req, res) =>
  res.json({ health_profile: req.user.health_profile || "none", allergies: req.user.allergies || "", profiles: PROFILES }));
app.put("/api/profile/health", auth, async (req, res) => {
  const hp = Object.keys(PROFILES).includes(req.body.health_profile) ? req.body.health_profile : "none";
  const al = String(req.body.allergies || "").slice(0, 120);
  await q("UPDATE users SET health_profile=$1, allergies=$2 WHERE id=$3", [hp, al, req.user.id]);
  res.json({ health_profile: hp, allergies: al });
});

/* per-dish nutrition + personalized verdict (auth optional) */
app.get("/api/menu/:id/nutrition", async (req, res) => {
  const { rows } = await q("SELECT * FROM menu_items WHERE id=$1", [+req.params.id]);
  const item = rows[0];
  if (!item) return res.status(404).json({ error: "Item not found." });
  let profile = "none", allergies = "";
  try {
    const p = jwt.verify((req.headers.authorization || "").replace("Bearer ", ""), JWT_SECRET);
    const u = await q("SELECT health_profile, allergies FROM users WHERE id=$1", [p.id]);
    profile = u.rows[0]?.health_profile || "none";
    allergies = u.rows[0]?.allergies || "";
  } catch {}
  const v = verdictFor(item, profile);
  const allergyFlags = [];
  for (const [k, re] of Object.entries(ALLERGENS))
    if (allergies.toLowerCase().includes(k) && re.test(item.name + " " + item.description))
      allergyFlags.push(k);
  res.json({ item, profile, profileLabel: PROFILES[profile], ...v, allergyFlags });
});

/* healthier swap */
app.get("/api/health/swap/:itemId", async (req, res) => {
  const { rows } = await q("SELECT * FROM menu_items WHERE id=$1", [+req.params.itemId]);
  const item = rows[0];
  if (!item) return res.status(404).json({ error: "Item not found." });
  const alts = await q(
    `SELECT m.*, r.name AS restaurant_name FROM menu_items m JOIN restaurants r ON r.id=m.restaurant_id
     WHERE m.available=TRUE AND m.id<>$1 AND m.veg >= $2 AND m.calories < $3 ORDER BY m.calories ASC LIMIT 12`,
    [item.id, item.veg, Math.round(item.calories * 0.85)]);
  if (!alts.rows.length) return res.json({ swap: null, message: "This is already one of the lighter options on the platform!" });
  const kw = item.name.toLowerCase().split(/\s+/);
  const scored = alts.rows.map(a => ({ a, s: (a.restaurant_id === item.restaurant_id ? 2 : 0) + kw.filter(w => w.length > 3 && a.name.toLowerCase().includes(w)).length + (a.protein >= item.protein ? 1 : 0) }));
  scored.sort((x, y) => y.s - x.s);
  const best = scored[0].a;
  res.json({ swap: best, message: `Try ${best.name} (${best.calories} kcal vs ${item.calories} kcal) — saves ${item.calories - best.calories} kcal.` });
});

/* health Q&A — Claude API if ANTHROPIC_API_KEY set, else rule-based */
app.post("/api/health/ask", auth, async (req, res) => {
  const { itemId, question } = req.body || {};
  const { rows } = await q("SELECT * FROM menu_items WHERE id=$1", [+itemId]);
  const item = rows[0];
  if (!item) return res.status(404).json({ error: "Item not found." });
  const qn = String(question || "").toLowerCase();
  const nutri = `${item.name}: ${item.calories} kcal, protein ${item.protein}g, carbs ${item.carbs}g, fat ${item.fat}g, sodium ${item.sodium}mg. ${item.veg ? "Vegetarian." : "Non-vegetarian."} Description: ${item.description}`;

  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model: "claude-haiku-4-5", max_tokens: 300,
          system: "You are a food-nutrition assistant for a delivery app. Answer briefly (2-4 sentences), practically, and add a safety note to confirm allergens with the restaurant. User health profile: " + (req.user.health_profile || "none") + ". Allergies: " + (req.user.allergies || "none"),
          messages: [{ role: "user", content: `Dish data: ${nutri}\n\nQuestion: ${question}` }],
        }),
      });
      const d = await r.json();
      if (d.content?.[0]?.text) return res.json({ answer: d.content[0].text, source: "claude" });
    } catch (e) { console.log("[ai] Claude call failed, using rules:", e.message); }
  }
  // rule-based fallback
  for (const [k, re] of Object.entries(ALLERGENS)) {
    if (qn.includes(k) || (k === "nuts" && qn.includes("nut"))) {
      const hit = re.test(item.name + " " + item.description);
      return res.json({
        answer: hit
          ? `⚠️ ${item.name} likely contains ${k} ingredients based on its description — best avoided with a ${k} allergy. Always confirm with the restaurant before ordering.`
          : `${item.name} doesn't appear to contain ${k} based on its listed ingredients, but cross-contamination is possible in kitchens — please confirm with the restaurant to be safe.`,
        source: "rules",
      });
    }
  }
  if (/healthy|good for me|should i/.test(qn)) {
    const v = verdictFor(item, req.user.health_profile || "none");
    return res.json({ answer: `For your profile (${PROFILES[req.user.health_profile || "none"]}): ${v.verdict === "good" ? "✅ a solid choice." : v.verdict === "okay" ? "🟡 fine in moderation." : "🔴 better as an occasional treat."} ${[...v.cons, ...v.pros].slice(0, 2).join(". ")}.`, source: "rules" });
  }
  if (/calorie|protein|carb|fat|sodium|nutrition/.test(qn))
    return res.json({ answer: `${item.name} (estimated per serving): ${item.calories} kcal · ${item.protein}g protein · ${item.carbs}g carbs · ${item.fat}g fat · ${item.sodium}mg sodium.`, source: "rules" });
  return res.json({ answer: `Here's what I know — ${nutri} Ask me about allergies ("is this safe with a peanut allergy?"), whether it fits your health goal, or for a healthier swap.`, source: "rules" });
});

/* auto daily nutrition tracking from orders */
app.get("/api/health/today", auth, async (req, res) => {
  const { rows } = await q(
    `SELECT COALESCE(SUM(m.calories*oi.qty),0)::int cal, COALESCE(SUM(m.protein*oi.qty),0)::int protein,
            COALESCE(SUM(m.carbs*oi.qty),0)::int carbs, COALESCE(SUM(m.fat*oi.qty),0)::int fat,
            COALESCE(SUM(m.sodium*oi.qty),0)::int sodium, COUNT(DISTINCT o.id)::int orders
     FROM orders o JOIN order_items oi ON oi.order_id=o.id JOIN menu_items m ON m.id=oi.menu_item_id
     WHERE o.user_id=$1 AND o.placed_at::date = CURRENT_DATE AND o.status <> 'Cancelled'`, [req.user.id]);
  const targets = { none: 2000, diabetic: 1800, gym: 2600, weight_loss: 1600, heart: 1900 };
  res.json({ ...rows[0], target: targets[req.user.health_profile || "none"] || 2000, profile: req.user.health_profile || "none" });
});

/* ============================================================
   PRICE DROP ALERTS
   ============================================================ */
app.post("/api/track/view/:itemId", auth, async (req, res) => {
  const { rows } = await q("SELECT price FROM menu_items WHERE id=$1", [+req.params.itemId]);
  if (!rows[0]) return res.status(404).json({ error: "Item not found." });
  await q(
    `INSERT INTO dish_views (user_id, menu_item_id, views, max_price, updated_at)
     VALUES ($1,$2,1,$3,now())
     ON CONFLICT (user_id, menu_item_id)
     DO UPDATE SET views = dish_views.views + 1, max_price = GREATEST(dish_views.max_price, $3), updated_at = now()`,
    [req.user.id, +req.params.itemId, rows[0].price]);
  res.json({ tracked: true });
});

app.get("/api/alerts", auth, async (req, res) => {
  const { rows } = await q(
    `SELECT m.id, m.name, m.emoji, m.img, m.price AS current_price, v.max_price AS seen_price,
            v.views, m.restaurant_id, r.name AS restaurant_name
     FROM dish_views v JOIN menu_items m ON m.id = v.menu_item_id JOIN restaurants r ON r.id = m.restaurant_id
     WHERE v.user_id = $1 AND v.views >= 3 AND m.price < v.max_price AND m.available = TRUE
     ORDER BY (v.max_price - m.price) DESC LIMIT 10`, [req.user.id]);
  res.json(rows.map(a => ({ ...a, saved: a.seen_price - a.current_price,
    message: `Price drop! ${a.name} is now ₹${a.current_price} (was ₹${a.seen_price}) — you viewed it ${a.views} times.` })));
});


/* ============================================================
   EXTERNAL DATA INTEGRATIONS
   ============================================================ */
/* Live weather → context-aware dish recommendations (Open-Meteo, no key needed) */
app.get("/api/weather-picks", async (req, res) => {
  const lat = +req.query.lat || 12.9718, lng = +req.query.lng || 79.1589; // default Katpadi
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation,weather_code`);
    const w = (await r.json()).current;
    const temp = Math.round(w.temperature_2m);
    const raining = w.precipitation > 0.2 || [51,53,55,61,63,65,80,81,82,95].includes(w.weather_code);
    let mood, message, re;
    if (raining) { mood = "rain"; message = `🌧️ Rainy in your area — perfect weather for hot, comforting food`; re = /coffee|momo|pakora|soup|noodle|biryani|dal|naan|kebab/i; }
    else if (temp >= 30) { mood = "hot"; message = `☀️ ${temp}°C right now — beat the heat with something cool`; re = /shake|smoothie|juice|salad|curd|tiramisu|pastry|velvet|lava/i; }
    else if (temp <= 20) { mood = "cold"; message = `🧣 A cool ${temp}°C — warm up with these`; re = /coffee|biryani|soup|dosa|dal|kebab|momo|naan/i; }
    else { mood = "pleasant"; message = `🌤️ ${temp}°C and pleasant — chef's picks for today`; re = /pizza|burger|dosa|bowl|biryani/i; }
    const { rows } = await q(
      `SELECT m.*, r2.name AS restaurant_name FROM menu_items m JOIN restaurants r2 ON r2.id=m.restaurant_id
       WHERE m.available=TRUE AND r2.is_open=TRUE`);
    const picks = rows.filter(m => re.test(m.name)).slice(0, 8);
    res.json({ temp, raining, mood, message, picks });
  } catch (e) {
    res.json({ temp: null, mood: "unknown", message: null, picks: [] }); // weather down → banner hides gracefully
  }
});

/* Delivery ETA — Google Maps Distance Matrix if key set, else distance-based estimate */
app.get("/api/delivery-eta/:restaurantId", async (req, res) => {
  const { rows } = await q("SELECT lat,lng,eta FROM restaurants WHERE id=$1", [+req.params.restaurantId]);
  const rest = rows[0];
  if (!rest) return res.status(404).json({ error: "Restaurant not found." });
  const lat = +req.query.lat, lng = +req.query.lng;
  if (!lat || !lng || !rest.lat) return res.json({ etaMin: null, source: "none" });
  if (process.env.GOOGLE_MAPS_API_KEY) {
    try {
      const u = `https://maps.googleapis.com/maps/api/distancematrix/json?origins=${rest.lat},${rest.lng}&destinations=${lat},${lng}&mode=driving&key=${process.env.GOOGLE_MAPS_API_KEY}`;
      const d = await (await fetch(u)).json();
      const el = d.rows?.[0]?.elements?.[0];
      if (el?.status === "OK")
        return res.json({ etaMin: Math.round(el.duration.value / 60) + 15, distanceKm: +(el.distance.value / 1000).toFixed(1), source: "google" });
    } catch {}
  }
  const dLat = (lat - rest.lat) * Math.PI / 180, dLng = (lng - rest.lng) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rest.lat * Math.PI / 180) * Math.cos(lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  res.json({ etaMin: Math.round(15 + (km / 22) * 60), distanceKm: +km.toFixed(1), source: "estimate" }); // 15 min prep + 22 km/h city speed
});

/* ============================================================
   FEED-A-RIDER FUND — tips become rider meal vouchers
   ============================================================ */
app.get("/api/fund/summary", async (req, res) => {
  const t = await q("SELECT COALESCE(SUM(tip),0)::int total FROM orders WHERE status <> 'Cancelled'");
  const v = await q("SELECT COALESCE(SUM(vouchers),0)::int issued, COALESCE(SUM(meals_redeemed),0)::int meals FROM riders");
  res.json({ totalTips: t.rows[0].total, vouchersIssued: v.rows[0].issued, mealsServed: v.rows[0].meals,
             available: t.rows[0].total - v.rows[0].issued * 100, voucherValue: 100 });
});

app.get("/api/admin/fund", auth, requireRole("admin"), async (req, res) => {
  const t = await q("SELECT COALESCE(SUM(tip),0)::int total FROM orders WHERE status <> 'Cancelled'");
  const riders = await q("SELECT * FROM riders ORDER BY id");
  const issued = riders.rows.reduce((s, r) => s + r.vouchers, 0);
  // "ML" busy-hour prediction: order histogram by hour (last 7 days) → peak 2h window → break before it
  const hist = await q(
    `SELECT EXTRACT(HOUR FROM placed_at)::int h, COUNT(*)::int n FROM orders
     WHERE placed_at > now() - interval '7 days' GROUP BY 1`);
  const byHour = Array(24).fill(0);
  hist.rows.forEach(r => byHour[r.h] = r.n);
  let peakStart = 19, best = -1;
  for (let h = 0; h < 23; h++) if (byHour[h] + byHour[h + 1] > best) { best = byHour[h] + byHour[h + 1]; peakStart = h; }
  const fmt = h => `${((h + 11) % 12) + 1}${h < 12 ? "am" : "pm"}`;
  res.json({
    totalTips: t.rows[0].total, vouchersIssued: issued, available: t.rows[0].total - issued * 100,
    riders: riders.rows, byHour,
    busyWindow: `${fmt(peakStart)}–${fmt(peakStart + 2)}`,
    breakSuggestion: best > 0
      ? `Predicted heavy load ${fmt(peakStart)}–${fmt(peakStart + 2)} — schedule rider meal breaks ${fmt(Math.max(0, peakStart - 1))}–${fmt(peakStart)}.`
      : "Not enough order history yet to predict busy hours.",
  });
});

app.post("/api/admin/fund/issue", auth, requireRole("admin"), async (req, res) => {
  const t = await q("SELECT COALESCE(SUM(tip),0)::int total FROM orders WHERE status <> 'Cancelled'");
  const riders = await q("SELECT * FROM riders ORDER BY vouchers ASC, id");
  const issued = riders.rows.reduce((s, r) => s + r.vouchers, 0);
  let available = Math.floor((t.rows[0].total - issued * 100) / 100);
  if (available <= 0) return res.status(400).json({ error: "Fund below ₹100 — collect more tips first." });
  let i = 0, gave = 0;
  while (available > 0) { // round-robin, lowest-voucher riders first
    await q("UPDATE riders SET vouchers = vouchers + 1 WHERE id=$1", [riders.rows[i % riders.rows.length].id]);
    available--; gave++; i++;
  }
  res.json({ issued: gave, message: `Issued ${gave} meal voucher${gave > 1 ? "s" : ""} (₹100 each) to riders 💛` });
});

/* ---------- serve built React app ---------- */
const dist = path.join(__dirname, "..", "client", "dist");
app.use(express.static(dist));
app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, "index.html")));

const PORT = process.env.PORT || 3000;
init()
  .then(() => app.listen(PORT, () => console.log(`FoodNest API + app → http://localhost:${PORT}`)))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });