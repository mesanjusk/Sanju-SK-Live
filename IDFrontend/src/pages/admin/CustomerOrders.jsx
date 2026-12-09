import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material';
import api from '../../api';
import { PageContainer, SurfaceCard } from '../../components/admin/AdminUiKit';

const formatDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });

export default function CustomerOrders() {
  const [mobile, setMobile] = useState('');
  const [response, setResponse] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  function reset(value = '') {
    request.current?.abort();
    request.current = null;
    setMobile(value); setResponse(null); setError(''); setLoading(false);
  }

  async function search(before = null) {
    if (!mobile.trim() || request.current) return;
    if (!before) setResponse(null);
    const controller = new AbortController();
    request.current = controller;
    setLoading(true); setError('');
    try {
      const { data } = await api.post('/api/workspace/customers/lookup', { mobile, before },
        { signal: controller.signal, timeout: 8000 });
      if (request.current === controller) setResponse(data);
    } catch (err) {
      if (request.current !== controller) return;
      const status = err.response?.status;
      if (status === 401 || status === 403) setResponse(null);
      setError(status === 400 ? 'Enter the exact ten-digit Indian mobile number, with optional +91.'
        : status === 429 ? 'Too many lookups. Wait a minute and try again.'
        : status === 403 || status === 401 ? 'Your account does not have access to customer history.'
        : 'Customer history could not be loaded. Try again.');
    } finally {
      if (request.current === controller) { request.current = null; setLoading(false); }
    }
  }

  return <PageContainer title="Customer order history" breadcrumb={['Workspace', 'Sales & operations']}>
    <SurfaceCard>
      <Stack gap={2}>
        <Typography color="text.secondary">Look up storefront orders by the mobile number used at checkout. The names below are from each order, not a verified customer profile. Calendar and E‑Invite are not included.</Typography>
        <Box component="form" onSubmit={e => { e.preventDefault(); void search(); }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} alignItems={{ sm: 'center' }}>
            <TextField size="small" label="Checkout mobile number" type="tel" autoComplete="off"
              inputProps={{ maxLength: 16, inputMode: 'tel' }} value={mobile} onChange={e => reset(e.target.value)} />
            <Button type="submit" variant="contained" disabled={loading || !mobile.trim()}>Find orders</Button>
            <Button type="button" onClick={() => reset()} disabled={!mobile && !response}>Clear</Button>
          </Stack>
        </Box>
        {loading && <Typography role="status">Looking up orders…</Typography>}
        {error && <Alert severity="warning">{error}</Alert>}
        {response && !response.entries.length && <Typography role="status">No storefront orders matched this mobile number.</Typography>}
        {response?.entries.length > 0 && <TableContainer component={Paper} variant="outlined">
          <Table size="small" aria-label="Storefront orders for this mobile number">
            <TableHead><TableRow><TableCell>Order ID</TableCell><TableCell>Name on order</TableCell><TableCell>Placed (IST)</TableCell><TableCell>Production stage</TableCell></TableRow></TableHead>
            <TableBody>{response.entries.map(order => <TableRow key={order.id}>
              <TableCell sx={{ fontFamily: 'monospace' }}>{order.id}</TableCell>
              <TableCell>{order.nameAtOrder || '—'}</TableCell>
              <TableCell>{order.placedAt ? formatDate.format(new Date(order.placedAt)) : '—'}</TableCell>
              <TableCell sx={{ textTransform: 'capitalize' }}>{order.stage?.replaceAll('_', ' ') ?? '—'}</TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </TableContainer>}
        {response?.entries.length > 0 && <Stack direction="row" gap={1} flexWrap="wrap">
          <Button onClick={() => search()} disabled={loading}>Most recent orders</Button>
          {response.nextBefore && <Button onClick={() => search(response.nextBefore)} disabled={loading}>Older orders</Button>}
        </Stack>}
      </Stack>
    </SurfaceCard>
  </PageContainer>;
}
