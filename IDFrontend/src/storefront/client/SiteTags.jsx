// Nothing to see: loads Google and Meta measurement when IDs are set in Admin
// and this visitor allowed it. The question itself appears only if switched on there.
import { lazy, Suspense, useEffect, useState } from 'react';
import { configureTags } from '../../hooks/analytics.js';
import { api } from './http.js';

const AnalyticsConsent = lazy(() => import('../../components/AnalyticsConsent.jsx'));
export default function SiteTags() {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => api('/api/storefront/config').then((c) => { configureTags(c.analytics); setAsk(c.analytics?.ask === true); }).catch(() => {}), 5000);
    return () => clearTimeout(t);
  }, []);
  return ask ? <Suspense fallback={null}><AnalyticsConsent /></Suspense> : null;
}
