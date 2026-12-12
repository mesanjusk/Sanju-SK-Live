import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { FaHome, FaSearch, FaShoppingBag, FaThLarge, FaWhatsapp } from 'react-icons/fa';
import { CART_EVENT, cartCount } from './shopApi';

export function useCartCount() {
  const [n, setN] = useState(cartCount);
  useEffect(() => {
    const on = (e) => setN(typeof e.detail === 'number' ? e.detail : cartCount());
    window.addEventListener(CART_EVENT, on);
    window.addEventListener('storage', on);
    return () => { window.removeEventListener(CART_EVENT, on); window.removeEventListener('storage', on); };
  }, []);
  return n;
}

export function CartButton({ className = 'sk-store-icon-btn' }) {
  const n = useCartCount();
  return (
    <Link to="/cart" className={className} aria-label={n ? `Cart, ${n} item${n === 1 ? '' : 's'}` : 'Cart'}>
      <FaShoppingBag aria-hidden="true" />
      {n > 0 && <span className="sk-store-cart-badge">{n > 99 ? '99+' : n}</span>}
    </Link>
  );
}

/** Sticky top bar: logo, rounded search, cart. Search submits to the storefront. */
export default function StoreHeader({ search = '', onSearch }) {
  const navigate = useNavigate();
  const [value, setValue] = useState(search);
  useEffect(() => setValue(search), [search]);
  const submit = (e) => {
    e.preventDefault();
    const q = value.trim();
    if (onSearch) onSearch(q);
    else navigate(q ? `/catalogue?q=${encodeURIComponent(q)}` : '/catalogue');
  };
  return (
    <header className="sk-store-header">
      <Link to="/" className="sk-store-logo" aria-label="SANJU SK Digital home">
        <img src="/images/sk-digital-final.svg" width="40" height="38" alt="" />
      </Link>
      <NavLink to="/catalogue" end className={({ isActive }) => 'sk-store-tab' + (isActive ? ' is-active' : '')}>Shop</NavLink>
      <form className="sk-store-search" role="search" onSubmit={submit}>
        <FaSearch aria-hidden="true" />
        <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Search cards, banners, signs…" aria-label="Search products" enterKeyHint="search" />
      </form>
      <CartButton />
    </header>
  );
}

/** Mobile bottom dock for the shop screens. */
export function StoreDock() {
  return (
    <nav className="sk-store-dock" aria-label="Shop navigation">
      <NavLink to="/" end aria-label="Home"><FaHome aria-hidden="true" /></NavLink>
      <NavLink to="/catalogue" end aria-label="Shop"><FaThLarge aria-hidden="true" /></NavLink>
      <CartButton className="sk-store-dock-cart" />
      <a href="https://wa.me/919372333633" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp"><FaWhatsapp aria-hidden="true" /></a>
    </nav>
  );
}
