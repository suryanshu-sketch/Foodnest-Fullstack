/* ============================================================
   FoodNest · db.js — PostgreSQL pool, schema, seed
   Works with any Postgres: Neon, Supabase, Railway, local.
   Set DATABASE_URL, e.g.
   postgres://user:pass@host/dbname?sslmode=require
   ============================================================ */
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || "postgres://foodnest:foodnest@localhost:5432/foodnest",
  ssl: process.env.DATABASE_URL && !process.env.DATABASE_URL.includes("localhost")
    ? { rejectUnauthorized: false } : false,
});

const q = (text, params) => pool.query(text, params);

async function migrate() {
  await q(`
  CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer',      -- customer | vendor | admin
    phone TEXT,
    phone_verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS restaurants (
    id SERIAL PRIMARY KEY,
    owner_id INT REFERENCES users(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    cuisine TEXT NOT NULL,
    tagline TEXT DEFAULT '',
    emoji TEXT DEFAULT '🍽️',
    img TEXT DEFAULT '',
    rating NUMERIC(2,1) DEFAULT 4.2,
    eta TEXT DEFAULT '25-35 min',
    price_for_two INT DEFAULT 400,
    offer TEXT DEFAULT '',
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    is_open BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS menu_items (
    id SERIAL PRIMARY KEY,
    restaurant_id INT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    price INT NOT NULL,
    veg BOOLEAN DEFAULT TRUE,
    emoji TEXT DEFAULT '🍲',
    img TEXT DEFAULT '',
    available BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id),
    restaurant_id INT REFERENCES restaurants(id),
    subtotal INT NOT NULL,
    discount INT DEFAULT 0,
    coupon TEXT,
    delivery_fee INT DEFAULT 0,
    total INT NOT NULL,
    payment_method TEXT DEFAULT 'Razorpay',
    payment_id TEXT,
    status TEXT NOT NULL DEFAULT 'Order Placed',
    timeline JSONB NOT NULL DEFAULT '[]',
    placed_at TIMESTAMPTZ DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS order_items (
    id SERIAL PRIMARY KEY,
    order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    menu_item_id INT,
    name TEXT NOT NULL,
    price INT NOT NULL,
    qty INT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS coupons (
    code TEXT PRIMARY KEY,
    type TEXT NOT NULL,          -- pct | flat
    val INT NOT NULL,
    cap INT NOT NULL,
    min_order INT NOT NULL DEFAULT 0,
    description TEXT NOT NULL,
    active BOOLEAN DEFAULT TRUE
  );
  CREATE TABLE IF NOT EXISTS dish_views (
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    menu_item_id INT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    views INT NOT NULL DEFAULT 0,
    max_price INT,
    updated_at TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (user_id, menu_item_id)
  );`);
  await q(`
  ALTER TABLE users ADD COLUMN IF NOT EXISTS health_profile TEXT DEFAULT 'none';
  ALTER TABLE users ADD COLUMN IF NOT EXISTS allergies TEXT DEFAULT '';
  ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS calories INT;
  ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS protein INT;
  ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS carbs INT;
  ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS fat INT;
  ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS sodium INT;
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS tip INT DEFAULT 0;`);
  await q(`
  CREATE TABLE IF NOT EXISTS riders (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    emoji TEXT DEFAULT '🛵',
    vouchers INT NOT NULL DEFAULT 0,
    meals_redeemed INT NOT NULL DEFAULT 0
  );`);
}

const SEED_RESTAURANTS = [
  { name:"Tandoor Junction", cuisine:"North Indian, Mughlai", tagline:"Charcoal smoke, butter gravies, midnight naans.", emoji:"🍛", img:"https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=800&q=80", rating:4.6, eta:"25-35 min", price_for_two:550, offer:"50% OFF up to ₹100", lat:12.9762, lng:79.1618,
    menu:[["Butter Chicken",289,false,"Slow-simmered tomato-makhani gravy","🍗","https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?w=400&q=80"],["Paneer Tikka",219,true,"Char-grilled, mint chutney on the side","🧀","https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?w=400&q=80"],["Garlic Naan (2)",79,true,"Blistered in the tandoor","🫓","https://images.unsplash.com/photo-1601050690597-df0568f70950?w=400&q=80"],["Dal Makhani",199,true,"48-hour simmered black lentils","🥘","https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=400&q=80"]] },
  { name:"Wok This Way", cuisine:"Chinese, Asian", tagline:"High flame, higher flavour.", emoji:"🥡", img:"https://images.unsplash.com/photo-1552611052-33e04de081de?w=800&q=80", rating:4.4, eta:"20-30 min", price_for_two:400, offer:"Free Momos above ₹399", lat:12.9665, lng:79.1508,
    menu:[["Hakka Noodles",179,true,"Tossed on a screaming-hot wok","🍜","https://images.unsplash.com/photo-1612929633738-8fe44f7ec841?w=400&q=80"],["Chilli Chicken",249,false,"Crisp, sticky, dangerously good","🌶️","https://images.unsplash.com/photo-1525755662778-989d0524087e?w=400&q=80"],["Veg Momos (8)",129,true,"Steamed, with fiery red chutney","🥟","https://images.unsplash.com/photo-1625398407796-82650a8c135f?w=400&q=80"],["Fried Rice",169,true,"Day-old rice, done right","🍚","https://images.unsplash.com/photo-1603133872878-684f208fb84b?w=400&q=80"]] },
  { name:"Slice Society", cuisine:"Pizza, Italian", tagline:"Hand-stretched. Wood-fired. Non-negotiable.", emoji:"🍕", img:"https://images.unsplash.com/photo-1513104890138-7c749659a591?w=800&q=80", rating:4.7, eta:"30-40 min", price_for_two:700, offer:"Flat ₹125 OFF above ₹499", lat:12.9558, lng:79.1420,
    menu:[["Margherita",259,true,"San Marzano, basil, fior di latte","🍕","https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=400&q=80"],["Pepperoni Blaze",349,false,"Double pepperoni, hot honey drizzle","🔥","https://images.unsplash.com/photo-1628840042765-356cda07504e?w=400&q=80"],["Garlic Knots (6)",149,true,"Butter, parsley, parmesan snow","🥖","https://images.unsplash.com/photo-1573140247632-f8fd74997d5c?w=400&q=80"],["Tiramisu",189,true,"Espresso-soaked, cocoa-dusted","🍰","https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?w=400&q=80"]] },
  { name:"Dosa District", cuisine:"South Indian", tagline:"Crispy at the edges, soft at heart.", emoji:"🥞", img:"https://images.unsplash.com/photo-1630383249896-424e482df921?w=800&q=80", rating:4.8, eta:"15-25 min", price_for_two:250, offer:"20% OFF on first order", lat:12.9721, lng:79.1585,
    menu:[["Ghee Roast Dosa",119,true,"Paper-crisp, podi-dusted","🥞","https://images.unsplash.com/photo-1668236543090-82eba5ee5976?w=400&q=80"],["Idli Sambar (4)",89,true,"Cloud-soft, drowned in sambar","☁️","https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=400&q=80"],["Filter Coffee",49,true,"Frothed the davara-tumbler way","☕","https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=400&q=80"],["Mysore Masala Dosa",139,true,"Red chutney smeared, potato-stuffed","🌶️","https://images.unsplash.com/photo-1694849789325-914b71ab4075?w=400&q=80"]] },
  { name:"Biryani Bay", cuisine:"Biryani, Hyderabadi", tagline:"Dum-sealed handis, saffron clouds.", emoji:"🍛", img:"https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=800&q=80", rating:4.5, eta:"30-40 min", price_for_two:500, offer:"Buy 1 Get 1 on Wednesdays", lat:12.9506, lng:79.1370,
    menu:[["Chicken Dum Biryani",269,false,"Long-grain basmati, 90-minute dum","🍗","https://images.unsplash.com/photo-1589302168068-964664d93dc0?w=400&q=80"],["Veg Biryani",199,true,"Garden vegetables, mint raita","🥕","https://images.unsplash.com/photo-1642821373181-696a54913e93?w=400&q=80"],["Chicken 65",189,false,"Curry-leaf crackle","🌶️","https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?w=400&q=80"],["Double Ka Meetha",99,true,"Hyderabadi bread pudding","🍮","https://images.unsplash.com/photo-1488477181946-6428a0291777?w=400&q=80"]] },
  { name:"Burger Barracks", cuisine:"Burgers, Fast Food", tagline:"Smashed patties, toasted brioche, zero mercy.", emoji:"🍔", img:"https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=800&q=80", rating:4.3, eta:"20-30 min", price_for_two:350, offer:"Free fries above ₹249", lat:12.9812, lng:79.1652,
    menu:[["Classic Smash Burger",179,false,"Double patty, secret sauce","🍔","https://images.unsplash.com/photo-1571091718767-18b5b1457add?w=400&q=80"],["Crispy Paneer Burger",149,true,"Golden-fried, mint mayo","🧀","https://images.unsplash.com/photo-1520072959219-c595dc870360?w=400&q=80"],["Loaded Fries",129,true,"Cheese sauce, jalapeños","🍟","https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=400&q=80"],["Oreo Shake",119,true,"Thick enough to stand a straw","🥤","https://images.unsplash.com/photo-1572490122747-3968b75cc699?w=400&q=80"]] },
  { name:"Andhra Spice House", cuisine:"Andhra, South Indian", tagline:"Meals on banana leaf, gunpowder everything.", emoji:"🔥", img:"https://images.unsplash.com/photo-1567337710282-00832b415979?w=800&q=80", rating:4.6, eta:"25-35 min", price_for_two:300, offer:"Full meals at ₹149 (12-3pm)", lat:12.9600, lng:79.1701,
    menu:[["Andhra Full Meals",149,true,"Unlimited rice, 4 curries, papad","🍽️","https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=400&q=80"],["Gongura Chicken",259,false,"Tangy sorrel-leaf gravy","🍗","https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?w=400&q=80"],["Pesarattu (2)",99,true,"Green-gram dosa, ginger chutney","🥞","https://images.unsplash.com/photo-1630383249896-424e482df921?w=400&q=80"],["Curd Rice",79,true,"Tempered, pomegranate pearls","🍚","https://images.unsplash.com/photo-1603133872878-684f208fb84b?w=400&q=80"]] },
  { name:"Sweet Tooth Studio", cuisine:"Desserts, Bakery", tagline:"Sugar, butter, and very good decisions.", emoji:"🍰", img:"https://images.unsplash.com/photo-1551024506-0bccd828d307?w=800&q=80", rating:4.7, eta:"15-25 min", price_for_two:250, offer:"15% OFF on cakes", lat:12.9744, lng:79.1543,
    menu:[["Choco Lava Cake",129,true,"Molten centre","🍫","https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=400&q=80"],["Red Velvet Slice",149,true,"Cream-cheese frosted","🍰","https://images.unsplash.com/photo-1586788680434-30d324b2d46f?w=400&q=80"],["Gulab Jamun (4)",89,true,"Warm, rose-syrup soaked","🟤","https://images.unsplash.com/photo-1601050690597-df0568f70950?w=400&q=80"],["Belgian Truffle Pastry",139,true,"Three layers of dark chocolate","🧁","https://images.unsplash.com/photo-1587668178277-295251f900ce?w=400&q=80"]] },
  { name:"Green Bowl Co.", cuisine:"Healthy, Salads", tagline:"Macro-counted, flavour-first bowls.", emoji:"🥗", img:"https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=800&q=80", rating:4.4, eta:"20-30 min", price_for_two:450, offer:"20% OFF for students", lat:12.9689, lng:79.1631,
    menu:[["Grilled Chicken Bowl",249,false,"Quinoa, greens, tahini","🥗","https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&q=80"],["Paneer Power Bowl",219,true,"Brown rice, roasted veg, hummus","🧀","https://images.unsplash.com/photo-1540420773420-3366772f4999?w=400&q=80"],["Fresh Fruit Smoothie",129,true,"No sugar added","🍓","https://images.unsplash.com/photo-1505252585461-04db1eb84625?w=400&q=80"],["Peanut Butter Toast",99,true,"Sourdough, banana, honey","🍞","https://images.unsplash.com/photo-1484723091739-30a097e8f929?w=400&q=80"]] },
  { name:"Kebab Karavan", cuisine:"Kebabs, BBQ, Mughlai", tagline:"Charcoal-kissed skewers, late into the night.", emoji:"🍢", img:"https://images.unsplash.com/photo-1544025162-d76694265947?w=800&q=80", rating:4.5, eta:"35-45 min", price_for_two:600, offer:"Flat ₹100 OFF above ₹599", lat:12.9450, lng:79.1495,
    menu:[["Chicken Seekh Kebab (6)",229,false,"Hand-minced, mint chutney","🍢","https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?w=400&q=80"],["Tangdi Kebab (4)",269,false,"Yogurt-marinated drumsticks","🍗","https://images.unsplash.com/photo-1610057099431-d73a1c9d2f2f?w=400&q=80"],["Hara Bhara Kebab (6)",169,true,"Spinach-pea patties","🥬","https://images.unsplash.com/photo-1601050690597-df0568f70950?w=400&q=80"],["Rumali Roti (2)",49,true,"Handkerchief-thin","🫓","https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=400&q=80"]] },
];

async function seed() {
  const { rows } = await q("SELECT COUNT(*)::int AS n FROM users");
  if (rows[0].n > 0) return;
  console.log("[db] Seeding demo data…");
  const hash = (p) => bcrypt.hashSync(p, 10);
  const admin = await q(
    "INSERT INTO users (name,email,password,role,phone,phone_verified) VALUES ('Admin','admin@foodnest.app',$1,'admin','9999999999',true) RETURNING id", [hash("admin123")]);
  const vendor = await q(
    "INSERT INTO users (name,email,password,role,phone,phone_verified) VALUES ('Demo Vendor','vendor@foodnest.app',$1,'vendor','8888888888',true) RETURNING id", [hash("vendor123")]);
  const vendorId = vendor.rows[0].id;

  for (const r of SEED_RESTAURANTS) {
    const res = await q(
      `INSERT INTO restaurants (owner_id,name,cuisine,tagline,emoji,img,rating,eta,price_for_two,offer,lat,lng)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [vendorId, r.name, r.cuisine, r.tagline, r.emoji, r.img, r.rating, r.eta, r.price_for_two, r.offer, r.lat, r.lng]);
    for (const [name, price, veg, desc, emoji, img] of r.menu)
      await q("INSERT INTO menu_items (restaurant_id,name,price,veg,description,emoji,img) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [res.rows[0].id, name, price, veg, desc, emoji, img]);
  }
  await q(`INSERT INTO coupons (code,type,val,cap,min_order,description) VALUES
    ('WELCOME20','pct',20,100,199,'20% off up to ₹100 on orders above ₹199'),
    ('FLAT50','flat',50,50,299,'₹50 off on orders above ₹299'),
    ('TASTY10','pct',10,75,0,'10% off up to ₹75, no minimum')
    ON CONFLICT (code) DO NOTHING`);
  await q(`INSERT INTO riders (name, emoji) VALUES
    ('Ravi Kumar','🛵'),('Sandhya P','🚴'),('Imran Sheikh','🛵'),('Lakshmi V','🛵')
    ON CONFLICT DO NOTHING`);
  console.log(`[db] Seeded ${SEED_RESTAURANTS.length} restaurants. Admin: admin@foodnest.app/admin123 · Vendor: vendor@foodnest.app/vendor123`);
}


/* ---- AI nutrition estimation (keyword heuristics per serving) ---- */
const NUTRI_RULES = [
  [/biryani/,            { cal: 550, p: 22, c: 68, f: 20, na: 980 }],
  [/butter chicken|gongura chicken|chilli chicken|tangdi|seekh/, { cal: 460, p: 30, c: 12, f: 30, na: 900 }],
  [/paneer tikka|hara bhara/, { cal: 320, p: 18, c: 14, f: 22, na: 650 }],
  [/dal makhani/,        { cal: 330, p: 13, c: 34, f: 16, na: 720 }],
  [/naan|roti|knots|toast/, { cal: 260, p: 7, c: 42, f: 7, na: 420 }],
  [/noodle/,             { cal: 420, p: 10, c: 62, f: 14, na: 1050 }],
  [/momo/,               { cal: 280, p: 10, c: 40, f: 8, na: 620 }],
  [/fried rice|curd rice/, { cal: 380, p: 8, c: 60, f: 11, na: 800 }],
  [/pizza|margherita|pepperoni/, { cal: 620, p: 24, c: 70, f: 26, na: 1250 }],
  [/tiramisu|cake|pastry|jamun|meetha|dessert|velvet/, { cal: 380, p: 5, c: 48, f: 18, na: 200 }],
  [/dosa|pesarattu/,     { cal: 220, p: 5, c: 34, f: 8, na: 380 }],
  [/idli/,               { cal: 160, p: 5, c: 32, f: 1, na: 320 }],
  [/coffee/,             { cal: 90,  p: 3, c: 12, f: 3, na: 40 }],
  [/shake/,              { cal: 420, p: 9, c: 58, f: 16, na: 220 }],
  [/smoothie/,           { cal: 180, p: 3, c: 40, f: 1, na: 20 }],
  [/burger/,             { cal: 520, p: 22, c: 44, f: 28, na: 950 }],
  [/fries/,              { cal: 460, p: 6, c: 56, f: 24, na: 780 }],
  [/meals|thali/,        { cal: 650, p: 18, c: 100, f: 18, na: 1100 }],
  [/bowl|salad/,         { cal: 340, p: 24, c: 32, f: 12, na: 480 }],
];
function estimateNutrition(name) {
  const n = name.toLowerCase();
  for (const [re, v] of NUTRI_RULES) if (re.test(n)) return v;
  return { cal: 350, p: 12, c: 40, f: 14, na: 600 };
}
async function backfillNutrition() {
  const { rows } = await q("SELECT id, name FROM menu_items WHERE calories IS NULL");
  for (const m of rows) {
    const v = estimateNutrition(m.name);
    await q("UPDATE menu_items SET calories=$2, protein=$3, carbs=$4, fat=$5, sodium=$6 WHERE id=$1",
      [m.id, v.cal, v.p, v.c, v.f, v.na]);
  }
  if (rows.length) console.log(`[nutrition] estimated labels for ${rows.length} dishes`);
}

async function init() { await migrate(); await seed(); await backfillNutrition(); }

module.exports = { q, pool, init, estimateNutrition };

