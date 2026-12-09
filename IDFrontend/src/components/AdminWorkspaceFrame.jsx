import { useEffect, useId, useRef, useState } from 'react';
import { Alert, Box, Button, LinearProgress } from '@mui/material';
import api from '../api';

export const EMBEDDED_ADMIN = import.meta.env.VITE_SK_STORE_EMBEDDED === '1';
const workspaces = {
  calendar: { title: 'SK Calendar', path: '/calendar/admin' },
  calendarReview: { title: 'Calendar artwork review', path: '/calendar/artwork-review' },
  weddingPdf: { title: 'Wedding PDF Studio', path: '/wedding-pdf-admin' },
  einvite: { title: 'E‑Invite', path: '/einvite-studio' },
};

export default function AdminWorkspaceFrame({ workspace }) {
  const { title, path } = workspaces[workspace];
  const frame = useRef(null);
  const name = 'sk-admin-' + useId().replaceAll(':', '');
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const config = { signal: controller.signal, timeout: 20000 };
    async function openWorkspace() {
      try {
        if (workspace === 'calendar') {
          const { data } = await api.post('/api/calendar-auth/issue', {}, config);
          if (!data?.token) throw Error('Calendar session unavailable.');
          if (controller.signal.aborted) return;
          const form = document.createElement('form');
          form.method = 'POST';
          form.action = '/calendar/api/admin/sso';
          form.target = name;
          const token = document.createElement('input');
          token.type = 'hidden';
          token.name = 'token';
          token.value = data.token;
          form.append(token);
          document.body.append(form);
          try { form.submit(); } finally { form.remove(); }
        } else {
          if (workspace === 'calendarReview') await api.post('/api/pdf-studio-auth/calendar-review/session', {}, config);
          if (workspace === 'weddingPdf') await api.post('/api/pdf-studio-auth/session', {}, config);
          if (workspace === 'einvite') await api.post('/api/pdf-studio-auth/invitation/session', {}, config);
          if (!controller.signal.aborted && frame.current) frame.current.src = path;
        }
      } catch {
        if (!controller.signal.aborted) {
          setOpening(false);
          setError('Could not open ' + title + '. Check your admin session and try again.');
        }
      }
    }
    void openWorkspace();
    return () => controller.abort();
  }, [attempt, name, path, title, workspace]);

  return <Box sx={{ minWidth: 0 }}>
    {opening && <LinearProgress aria-label={'Opening ' + title} />}
    {error && <Alert severity="warning" action={<Button onClick={() => {
      setError(''); setOpening(true); setAttempt(value => value + 1);
    }}>Retry</Button>}>{error}</Alert>}
    <Box component="iframe" ref={frame} name={name} title={title}
      onLoad={() => setOpening(false)}
      sx={{ display: 'block', width: '100%', height: { xs: 'calc(100dvh - 140px)', md: 'calc(100dvh - 160px)' },
        minHeight: 360, border: '1px solid', borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper' }} />
  </Box>;
}
