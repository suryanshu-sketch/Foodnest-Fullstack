# 🍜 FoodNest — Full-Stack Food Ordering Platform

Live Demo: https://foodnest-fullstack.onrender.com/

Production-grade rebuild: **React (Vite) + Node/Express + PostgreSQL + JWT + Razorpay + Cloudinary**.

## Features
- 🔐 JWT authentication with bcrypt-hashed passwords — customer, **vendor** and **admin** roles
- 🐘 PostgreSQL database (works with Neon, Supabase, Railway or local Postgres) — auto-migrates and seeds on first boot
- 🏪 **Vendor dashboard** — create restaurants, add/edit/delete menu items, mark items out of stock, accept orders and update their status
- 🛡️ **Admin dashboard** — revenue, order and user stats, live order table, user list
- 🛒 Cart, coupons (server-validated), OTP phone verification, live order tracking
- 💳 **Razorpay checkout (test mode)** with server-side signature verification — falls back to a simulated gateway when no keys are set, so it always runs
- 🖼️ **Cloudinary image upload** for dish/restaurant photos (URL paste works without it)
- 📍 GPS location detection with distance-sorted restaurants
- 🤖 Assistant chatbot reading live data (orders, coupons, restaurants)
- 📱 Fully responsive React SPA with the FoodNest design system

## Project structure
```
foodnest-pro/
├── server/          Express API (index.js) + Postgres layer (db.js)
└── client/          React app (Vite) → builds to client/dist, served by Express
```

## Run locally
Needs Node 18+ and a Postgres database.

```bash
npm run build     # installs client+server deps and builds the React app
DATABASE_URL=postgres://user:pass@localhost:5432/foodnest npm start
# → http://localhost:3000
```
For frontend development with hot reload: `cd client && npm run dev` (proxies /api to :3000).

**Demo accounts (seeded automatically):**
| Role | Email | Password |
|---|---|---|
| Admin | admin@foodnest.app | admin123 |
| Vendor (owns all 10 seed restaurants) | vendor@foodnest.app | vendor123 |
| Customer | sign up in the app | — |

## Environment variables
| Var | Required | What it does |
|---|---|---|
| `DATABASE_URL` | ✅ | Postgres connection string |
| `JWT_SECRET` | ✅ in production | Signs auth tokens — any long random string |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | optional | Enables real Razorpay test-mode checkout; without them, a simulated gateway is used |
| `CLOUDINARY_URL` | optional | Enables image uploads; without it, vendors paste image URLs |
| `PORT` | set by host | Server port (default 3000) |

## Going live (all free tiers)

**1. Database — Neon (neon.tech)**
Sign up → Create project → copy the connection string (starts `postgres://...neon.tech/...?sslmode=require`). That's your `DATABASE_URL`.

**2. Payments — Razorpay (razorpay.com)**
Sign up → Dashboard stays in **Test Mode** by default → Settings → API Keys → Generate Test Key. Copy Key ID (`rzp_test_...`) and Key Secret.
Test payment methods at checkout: card `4111 1111 1111 1111` (any future expiry, any CVV) or UPI `success@razorpay`.

**3. Images — Cloudinary (cloudinary.com)**
Sign up free → Dashboard shows your `CLOUDINARY_URL` (format `cloudinary://key:secret@cloudname`).

**4. Hosting — Render (render.com)**
Push this folder to GitHub, then: New → Web Service → select repo →
- Build command: `npm run build`
- Start command: `npm start`
- Add the environment variables above
- Instance: Free

Render gives you HTTPS automatically, so GPS location and Razorpay both work on the live URL.

## API overview
```
POST /api/auth/register · /api/auth/login · GET /api/auth/me
GET  /api/restaurants · /api/restaurants/:id · /api/search?q=
POST /api/restaurants            (vendor)   PUT/DELETE /api/restaurants/:id
POST /api/restaurants/:id/menu   (vendor)   PUT/DELETE /api/menu/:itemId
POST /api/upload                 (vendor, Cloudinary)
GET  /api/coupons · POST /api/coupons/preview
POST /api/otp/send · /api/otp/verify
POST /api/payments/create-order · POST /api/orders
GET  /api/orders · /api/orders/:id
GET  /api/vendor/orders · PUT /api/orders/:id/status   (vendor)
GET  /api/admin/stats · /api/admin/users               (admin)
POST /api/chat
```
