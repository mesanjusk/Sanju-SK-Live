import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import CategoryIcon from '@mui/icons-material/Category';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import ImageIcon from '@mui/icons-material/Image';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import LeaderboardIcon from '@mui/icons-material/Leaderboard';
import { StatCard, SurfaceCard, PageContainer } from './AdminUiKit';
import { shouldRefreshWorkspace } from './workspaceSummaryRefresh.mjs';
import { roleLabels } from './workspaceNavigation.mjs';
import api from '../../api';

const metrics = [
  ['products', 'Total Products', 'canManageProducts', Inventory2Icon],
  ['categories', 'Categories', 'canManageCategories', CategoryIcon],
  ['subcategories', 'Subcategories', 'canManageCategories', AccountTreeIcon],
  ['banners', 'Banners', 'canManageBanners', ImageIcon],
  ['leads', 'Total Leads', 'canManageLeads', LeaderboardIcon],
  ['leadsToday', "Today's Leads (IST)", 'canManageLeads', LeaderboardIcon],
  ['newLeads', 'New Leads', 'canManageLeads', WhatsAppIcon],
];

export default function WorkspaceOverview({ onNavigate, permissions, name, role }) {
  const allowed = metrics.filter(([, , permission]) => role === 'admin' || permissions[permission] === true);
  const scope = allowed.map(([key]) => key).join(',');
  const refresh = useRef(null);
  const [response, setResponse] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setResponse(null); setError(''); setLoading(false);
    if (!scope) return;
    let lastAttempt = -Infinity;
    let active = true, inProgress;
    function request(manual = false) {
      const time = Date.now();
      if (!shouldRefreshWorkspace({ manual, inProgress, visibility: document.visibilityState,
        focused: document.hasFocus(), time, lastAttempt })) return;
      lastAttempt = time;
      const controller = new AbortController();
      inProgress = controller;
      setLoading(true); setError('');
      api.get('/api/workspace/summary', { signal: controller.signal, timeout: 8000 })
        .then(({ data }) => {
          if (active) setResponse({ ...data, scope });
        }).catch(err => {
          if (active) {
            if ([401, 403].includes(err.response?.status)) setResponse(null);
            setError('Workspace statistics could not be refreshed.');
          }
        }).finally(() => {
          inProgress = undefined;
          if (active) setLoading(false);
        });
    }
    const check = () => request();
    refresh.current = () => request(true);
    check();
    const interval = window.setInterval(check, 15_000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      active = false;
      inProgress?.abort();
      window.clearInterval(interval);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
      refresh.current = null;
    };
  }, [scope]);
  const summary = response?.scope === scope ? response : null;
  const unavailable = (summary?.unavailable ?? []).length > 0;
  const lastUpdated = summary?.asOf && Object.keys(summary.metrics ?? {}).length > 0
    ? new Date(summary.asOf).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : '';

  return (
    <PageContainer title={'Welcome, '+name} breadcrumb={['Workspace', roleLabels[role]||'Team member']}>
      <Typography color="text.secondary">Your workspace shows only the tools available to your account.</Typography>
      {allowed.length > 0 && <>
        <Stack direction="row" gap={2} alignItems="center" flexWrap="wrap">
          <Button variant="outlined" onClick={() => refresh.current?.()} disabled={loading}>Refresh statistics</Button>
          <Typography variant="body2" color="text.secondary" role="status">
            {loading ? 'Refreshing statistics…' : lastUpdated ? 'Last updated ' + lastUpdated : 'Statistics not yet available'}
          </Typography>
        </Stack>
        {error && <Alert severity="warning">{error} {lastUpdated && 'Showing the last available counts.'}</Alert>}
        {unavailable && <Alert severity="warning">Some counts are temporarily unavailable.</Alert>}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))', xl: 'repeat(4,minmax(0,1fr))' }, gap: 2 }}>
          {allowed.map(([key, label, , Icon]) => <StatCard key={key} label={label} value={summary?.metrics?.[key]} Icon={Icon} />)}
        </Box>
      </>}
      <SurfaceCard>
        <Typography variant="subtitle2" fontWeight={600} mb={2}>Quick Actions</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 1.5 }}>
          {[
            { label: 'Orders & production',key:'orders',show:permissions.canManageOrders },
            { label: '+ Add Product',  key: 'listings',      show: permissions.canManageProducts },
            { label: '+ Add Video',    key: 'videos',        show: permissions.canManageProducts },
            { label: '+ Add Category', key: 'categories',    show: permissions.canManageCategories },
            { label: '+ Upload Banner',key: 'banners',       show: permissions.canManageBanners },
            { label: 'View Leads',     key: 'leads',         show: permissions.canManageLeads },
            { label: 'WA Inbox',       key: 'inbox',         show: permissions.canManageWhatsApp },
            { label: 'WhatsApp Bot',   key: 'whatsapp-bot',  show: permissions.canManageWhatsApp },
            { label: 'Users',          key: 'users',         show: permissions.canManageUsers },
            { label: 'Settings',       key: 'confis',        show: permissions.canManageSettings },
          ].filter((a) => a.show).map((a) => (
            <Button key={a.key} variant="outlined" color="primary" size="small"
              onClick={() => onNavigate(a.key)}
              sx={{ borderRadius: 2, textTransform: 'none', py: 1.5 }}>
              {a.label}
            </Button>
          ))}
        </Box>
      </SurfaceCard>
    </PageContainer>
  );
}
