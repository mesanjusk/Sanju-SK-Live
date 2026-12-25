// Frame for the newer shop pages: the same header, chips, buttons and phone
// dock as the existing shop (components/store), nothing of its own.
import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import StoreHeader, { StoreDock } from '../components/store/StoreHeader';
import { trackWhatsAppClick } from '../hooks/analytics.js';
import { saved } from './client/store.js';
import '../components/store/store.css';
import './storefront.css';

const WEDDING = [{ slug: 'wedding-cards', name: 'Wedding cards' }];
export function ShopTabs({ categories = WEDDING, current = '' }) {
  const go = useNavigate(), n = saved.use().length;
  const tab = (path, label) => <button key={path} type="button" className={current === path ? 'is-active' : ''} aria-pressed={current === path} onClick={() => go(path)}>{label}</button>;
  return (
    <nav className="sk-store-chips" aria-label="Shop sections">
      {categories.map((c) => tab('/shop/' + c.slug, c.name))}
      {tab('/shortlist', n ? `Shortlist (${n})` : 'Shortlist')}
      {tab('/wedding-packages', 'Wedding packages')}
    </nav>
  );
}

export default function Shell({ children, categories, current, search = '', onSearch, dock = true }) {
  useEffect(() => {
    const tap = (e) => { const a = e.target.closest?.('a[data-wa]'); if (a) trackWhatsAppClick(a.dataset.wa || ''); };
    document.addEventListener('click', tap);
    return () => document.removeEventListener('click', tap);
  }, []);
  return (
    <div className="sk-store st">
      <StoreHeader search={search} onSearch={onSearch} />
      <ShopTabs categories={categories} current={current} />
      <main className="sk-store-main">{children}</main>
      {dock && <StoreDock />}
    </div>
  );
}

/** A page of text and forms, as wide as the existing cart. */
export const Narrow = ({ children }) => <div className="sk-cart st-narrow">{children}</div>;
export const Empty = ({ children }) => <div className="sk-store-empty" role="status">{children}</div>;
export const Failed = ({ message, onRetry }) => <Empty><p>{message || 'This is taking a moment to load.'}</p><button type="button" className="sk-store-btn" onClick={onRetry}>Try again</button></Empty>;
export const Gone = ({ children = 'This page is not available.' }) => <Empty><p>{children}</p><Link to="/catalogue" className="sk-store-btn">Browse all products</Link></Empty>;
