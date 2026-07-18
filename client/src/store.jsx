import { createContext, useContext, useEffect, useState } from "react";
import { api, toast } from "./api";

const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }) {
  const [user, setUser] = useState(null);
  const [cart, setCart] = useState([]);       // {itemId,name,price,emoji,img,qty}
  const [coupon, setCoupon] = useState(null); // {code,discount}
  const [geo, setGeo] = useState(null);       // {lat,lng,label}
  const [cartOpen, setCartOpen] = useState(false);

  useEffect(() => {
    if (localStorage.getItem("fn_token"))
      api("/api/auth/me").then(d => setUser(d.user)).catch(() => localStorage.removeItem("fn_token"));
  }, []);

  const login = (token, u) => { localStorage.setItem("fn_token", token); setUser(u); };
  const logout = () => { localStorage.removeItem("fn_token"); setUser(null); setCart([]); setCoupon(null); toast("Logged out — see you soon 👋"); };

  const addToCart = (m) => {
    setCart(c => {
      const f = c.find(x => x.itemId === m.id);
      return f ? c.map(x => x.itemId === m.id ? { ...x, qty: x.qty + 1 } : x)
               : [...c, { itemId: m.id, name: m.name, price: m.price, emoji: m.emoji, img: m.img, qty: 1 }];
    });
    toast(`${m.name} added to cart`);
  };
  const changeQty = (id, d) =>
    setCart(c => c.map(x => x.itemId === id ? { ...x, qty: x.qty + d } : x).filter(x => x.qty > 0));

  const totals = (() => {
    const sub = cart.reduce((s, c) => s + c.price * c.qty, 0);
    const fee = sub === 0 ? 0 : sub >= 500 ? 0 : 39;
    const disc = coupon ? Math.min(coupon.discount, sub) : 0;
    return { sub, fee, disc, grand: sub - disc + fee };
  })();

  const detectLocation = () => {
    if (!navigator.geolocation) return toast("GPS not supported on this browser");
    toast("Detecting your location… 📡");
    navigator.geolocation.getCurrentPosition(async pos => {
      const { latitude: lat, longitude: lng } = pos.coords;
      let label = `${lat.toFixed(3)}, ${lng.toFixed(3)}`;
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=14`,
          { headers: { "Accept-Language": "en" } });
        const d = await r.json(); const a = d.address || {};
        label = [a.suburb || a.neighbourhood || a.village || a.town, a.city || a.county || a.state_district]
          .filter(Boolean).slice(0, 2).join(", ") || d.name || label;
      } catch {}
      setGeo({ lat, lng, label });
      toast(`📍 Location set: ${label}`);
    }, err => toast(err.code === 1 ? "Location permission denied" : "Couldn't get location"),
    { enableHighAccuracy: true, timeout: 10000 });
  };

  return <Ctx.Provider value={{
    user, setUser, login, logout, cart, setCart, addToCart, changeQty, totals,
    coupon, setCoupon, geo, detectLocation, cartOpen, setCartOpen,
  }}>{children}</Ctx.Provider>;
}
