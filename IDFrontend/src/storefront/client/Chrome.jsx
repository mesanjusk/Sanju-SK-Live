'use client';
import { lazy, Suspense, useEffect, useState } from 'react';
import { saved, useCartCount } from './store.js';
import { configureTags, trackAnalyticsEvent, trackWhatsAppClick } from '../../hooks/analytics.js';

const AnalyticsConsent = lazy(() => import('../../components/AnalyticsConsent.jsx'));
const Badge = ({ n, what }) => (n > 0 ? <b className="st-badge" aria-label={`${n} ${what}`}>{n > 99 ? '99+' : n}</b> : null);
export const SavedCount = () => <Badge n={saved.use().length} what="saved" />;
export const CartCount = () => <Badge n={useCartCount()} what="in cart" />;

/** Page view and WhatsApp taps, measured only after the visitor allows it. The
 *  notice that asks is off unless switched on in Admin; the footer always links
 *  to the choice. */
export function PageTools({ config }) {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    configureTags(config?.analytics);
    const view = () => trackAnalyticsEvent('pageview');
    view();
    const taps = (e) => { const a = e.target.closest?.('a[href^="https://wa.me/"]'); if (a) trackWhatsAppClick(a.dataset.wa || ''); };
    window.addEventListener('sk-analytics-consent', view); document.addEventListener('click', taps);
    const t = setTimeout(() => setAsk(config?.analytics?.ask === true), 5000); // the notice itself is not needed for the first view
    return () => { window.removeEventListener('sk-analytics-consent', view); document.removeEventListener('click', taps); clearTimeout(t); };
  }, [config]);
  return ask ? <Suspense fallback={null}><AnalyticsConsent /></Suspense> : null;
}
/** One event when a page opens, for example a product view. */
export function Seen({ event, ...data }) {
  useEffect(() => { trackAnalyticsEvent(event, data); }, [event]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
