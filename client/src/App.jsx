import { BrowserRouter, Routes, Route } from "react-router-dom";
import { StoreProvider } from "./store.jsx";
import { Nav, CartDrawer, Chatbot, Footer, Toast } from "./components.jsx";
import { Home, Restaurants, Restaurant, Orders, Login } from "./pages/customer.jsx";
import { Vendor, Admin } from "./pages/dashboards.jsx";

export default function App() {
  return (
    <StoreProvider>
      <BrowserRouter>
        <Nav />
        <main>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/restaurants" element={<Restaurants />} />
            <Route path="/restaurant/:id" element={<Restaurant />} />
            <Route path="/orders" element={<Orders />} />
            <Route path="/login" element={<Login />} />
            <Route path="/vendor" element={<Vendor />} />
            <Route path="/admin" element={<Admin />} />
          </Routes>
        </main>
        <CartDrawer />
        <Chatbot />
        <Footer />
        <Toast />
      </BrowserRouter>
    </StoreProvider>
  );
}
