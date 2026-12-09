import { useEffect, useRef, useState } from 'react';
import {
  Alert, Box, Button, Paper, Stack, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import api from '../../api';
import { PageContainer, SurfaceCard } from '../../components/admin/AdminUiKit';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const asMoney = paise => paise == null ? '—' : money.format(paise / 100);
const labels = {
  needs_review: 'Needs review',
  gateway_refunded: 'Verified gateway capture, fully refunded',
  gateway_partially_refunded: 'Verified gateway capture, partially refunded',
  gateway_captured: 'Verified gateway capture',
  awaiting_gateway: 'Awaiting gateway confirmation',
  cancelled: 'Production cancelled',
  offline_recorded: 'Offline recorded, not reconciled',
  quoted: 'Quotation issued',
  awaiting_quote: 'Awaiting quotation',
};

export default function WorkspacePayments() {
  const [order, setOrder] = useState('');
  const [query, setQuery] = useState(null);
  const [response, setResponse] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(null);

  useEffect(() => {
    if (query === null) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true); setResponse(null); setError('');
    api.get('/api/workspace/payments', { params: query, signal: controller.signal, timeout: 8000 })
      .then(({ data }) => { if (request.current === controller) setResponse(data); })
      .catch(err => {
        if (request.current !== controller) return;
        setError([401, 403].includes(err.response?.status) ? 'Your account cannot access payments.'
          : err.response?.status === 400 ? 'Enter the full order ID shown in the order workspace.'
          : 'Payments could not be loaded. Try again.');
      })
      .finally(() => { if (request.current === controller) setLoading(false); });
    return () => { request.current = null; controller.abort(); };
  }, [query]);

  return <PageContainer title="Payments" breadcrumb={['Workspace', 'Finance']}>
    <SurfaceCard>
      <Stack gap={2}>
        <Typography color="text.secondary">Read-only storefront order history. This does not include MISBoth, Calendar or E‑Invite records. Offline amounts were entered by staff and have not been verified against a bank.</Typography>
        <Box component="form" onSubmit={e => {
          e.preventDefault();
          const id = order.trim();
          setQuery(id ? { order: id } : {});
        }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} alignItems={{ sm: 'center' }}>
            <TextField size="small" label="Exact order ID" value={order} onChange={e => setOrder(e.target.value)}
              inputProps={{ maxLength: 24, autoComplete: 'off' }} />
            <Button type="submit" variant="contained" disabled={loading || !order.trim()}>Find order</Button>
            <Button type="button" disabled={loading} onClick={() => { setOrder(''); setQuery({}); }}>Latest orders</Button>
          </Stack>
        </Box>
        {query === null && <Typography role="status">Enter an order ID or choose Latest orders to view payments.</Typography>}
        {loading && <Typography role="status">Loading payments…</Typography>}
        {error && <Alert severity="warning" action={<Button onClick={() => setQuery({ ...query })}>Retry</Button>}>{error}</Alert>}
        {response && !response.entries.length && <Typography role="status">No storefront orders matched.</Typography>}
        {response?.entries.length > 0 && <>
          <TableContainer component={Paper} variant="outlined">
            <Table size="small" aria-label="Storefront order payment history">
              <TableHead><TableRow>
                <TableCell>Order ID / date (IST)</TableCell><TableCell>Payment state</TableCell>
                <TableCell align="right">Quote</TableCell><TableCell align="right">Gateway captured</TableCell>
                <TableCell align="right">Gateway refunded</TableCell><TableCell align="right">Offline recorded</TableCell>
                <TableCell align="right">Estimated quote balance</TableCell>
              </TableRow></TableHead>
              <TableBody>{response.entries.map(row => <TableRow key={row.id}>
                <TableCell><Typography component="div" variant="body2" sx={{ fontFamily: 'monospace' }}>{row.id}</Typography>
                  <Typography variant="caption">{row.placedAt ? date.format(new Date(row.placedAt)) : '—'}</Typography></TableCell>
                <TableCell>{labels[row.state] ?? labels.needs_review}
                  {row.productionCancelled && row.state !== 'cancelled' && <Typography variant="caption" display="block">Production cancelled</Typography>}
                  {row.pendingGatewayPaise !== null && <Typography variant="caption" display="block">{asMoney(row.pendingGatewayPaise)} awaits confirmation</Typography>}
                </TableCell>
                <TableCell align="right">{asMoney(row.quotePaise)}</TableCell>
                <TableCell align="right">{asMoney(row.gatewayCapturedPaise)}</TableCell>
                <TableCell align="right">{asMoney(row.gatewayRefundPaise)}</TableCell>
                <TableCell align="right">{asMoney(row.offlineRecordedPaise || null)}</TableCell>
                <TableCell align="right">{row.offlineExceedsQuote ? 'Check offline amount' : asMoney(row.estimatedBalancePaise)}</TableCell>
              </TableRow>)}</TableBody>
            </Table>
          </TableContainer>
          <Typography variant="body2" color="text.secondary">The estimated balance is a confirmed quote less recorded offline amounts, only when no gateway capture or pending payment is involved. It is not a reconciled ledger balance.</Typography>
          {response.nextBefore && <Button sx={{ alignSelf: 'flex-start' }} onClick={() => setQuery({ before: response.nextBefore })}>Older orders</Button>}
        </>}
      </Stack>
    </SurfaceCard>
  </PageContainer>;
}
