import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogContent, DialogTitle, Divider, Link, MenuItem, Stack, Tab, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import api from '../../api';
import { PageContainer, SurfaceCard } from '../../components/admin/AdminUiKit';
import { FONTS } from '../../studio/fonts.mjs';
import { PrintPage } from '../../studio/print/PrintPage.jsx';
import { usePageAspect } from '../../studio/print/usePageAspect.js';
import { usePreviewFonts } from '../../studio/print/usePreviewFonts.js';
import { designOf, downloadUrl, lineDetails, stageLabel, whatsappLink, wordingText } from './cartOrderModel.mjs';
import WebsiteLine from './WebsiteLine';
import '../../studio/print/print-studio.css';

// Orders customers confirmed from the website cart, with the exact design they
// made. Each is also a normal MIS order, where staff change its progress and bill;
// this is for the artwork, print file, proof and price link.
const BASE = '/api/workspace/cart-orders';
export const STAGE_COLOR = { new: 'error', designing: 'warning', proof_sent: 'info', printing: 'primary', ready: 'success', delivered: 'default', cancelled: 'default' };
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const when = (value) => (value ? dateTime.format(new Date(value)) : '—');
const rupees = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const message = (error, fallback) => error.response?.data?.message || fallback;
const price = (o) => (o.free ? 'Free' : o.estimate ? rupees(o.estimate) + (o.needsQuote ? ' + quote' : '') : 'To quote');
const StageChip = ({ stage }) => <Chip size="small" label={stageLabel(stage)} color={useContext(Screen).colors[stage] || 'default'} />;

// The screen itself is set up in storefront/PriceApproval.jsx.
// Parts: rowNote(order), isLocked(stage, order), progressHint(order), Facts, Steps, LineExtra.
const Screen = createContext(null);

export default function CartOrders({ screen }) {
  const [params, setParams] = useSearchParams();
  const orderUuid = params.get('order');
  const show = (id) => setParams(id ? { tab: screen.tab, order: id } : { tab: screen.tab });
  // The list stays mounted behind an open order, so its search and page are kept.
  const [version, setVersion] = useState(0);
  return <Screen.Provider value={screen}>
    {orderUuid && <CartOrder key={orderUuid} orderUuid={orderUuid} onBack={() => show('')} onChanged={() => setVersion((v) => v + 1)} />}
    <Box hidden={Boolean(orderUuid)}><CartOrderList version={version} onOpen={show} /></Box>
  </Screen.Provider>;
}

function CartOrderList({ version, onOpen }) {
  const screen = useContext(Screen);
  const [stage, setStage] = useState('');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef(null);

  const load = useCallback(async (before = null) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true); setError('');
    try {
      const { data: next } = await api.post(BASE + '/list', { stage, search, before }, { signal: controller.signal, timeout: 15000 });
      setData((old) => (before && old ? { ...next, orders: [...old.orders, ...next.orders] } : next));
    } catch (err) {
      if (request.current === controller) setError(message(err, 'Cart orders could not be loaded. Try again.'));
    } finally {
      if (request.current === controller) setLoading(false);
    }
  }, [stage, search]);
  useEffect(() => { void load(); return () => { request.current?.abort(); request.current = null; }; }, [load, version]);

  const total = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : 0;
  const priced = data?.orders.some((o) => o.estimate !== undefined);
  return (
    <PageContainer title={screen.title} breadcrumb={['Workspace', screen.group]}
      actions={<Button onClick={() => load()} disabled={loading}>Refresh</Button>}>
      <SurfaceCard sx={{ p: { xs: 2, md: 3 } }}>
        <Stack sx={{ gap: 2 }}>
          <Box component="form" onSubmit={(e) => { e.preventDefault(); setSearch(typed.trim()); }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1.5 }}>
              <TextField size="small" label="Name, mobile or order number" value={typed} onChange={(e) => setTyped(e.target.value)}
                sx={{ minWidth: { sm: 300 } }} slotProps={{ htmlInput: { maxLength: 80 } }} />
              <Button type="submit" variant="contained">Search</Button>
              {search && <Button onClick={() => { setTyped(''); setSearch(''); }}>Clear</Button>}
            </Stack>
          </Box>
          <Tabs value={stage} onChange={(_e, value) => setStage(value)} variant="scrollable" allowScrollButtonsMobile aria-label="Order stage">
            <Tab value="" label={`All (${total})`} />
            {screen.stages.map(([key, label]) => <Tab key={key} value={key} label={`${label} (${data?.counts[key] ?? 0})`} />)}
          </Tabs>
          {error && <Alert severity="warning" action={<Button onClick={() => load()}>Retry</Button>}>{error}</Alert>}
          {loading && !data && <CircularProgress size={24} aria-label="Loading cart orders" />}
          {data && !data.orders.length && !loading && <Typography role="status" sx={{ color: 'text.secondary' }}>{search || stage ? 'No orders match.' : 'No cart orders yet.'}</Typography>}
          {data?.orders.length > 0 && <TableContainer sx={{ opacity: loading ? 0.6 : 1 }}>
            <Table size="small" aria-label={screen.title}>
              <TableHead><TableRow><TableCell>Order</TableCell><TableCell>Customer</TableCell><TableCell>Items</TableCell>{priced && <TableCell>Estimate</TableCell>}<TableCell>Stage</TableCell></TableRow></TableHead>
              <TableBody>{data.orders.map((o) => (
                <TableRow key={o.orderUuid} hover onClick={() => onOpen(o.orderUuid)} sx={{ cursor: 'pointer', verticalAlign: 'top' }}>
                  <TableCell><Link component="button" type="button" sx={{ fontWeight: 600 }} onClick={(e) => { e.stopPropagation(); onOpen(o.orderUuid); }}>{o.orderNumber}</Link>{o.misOrder && <Typography variant="body2">MIS order {o.misOrder}</Typography>}
                    <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>{when(o.createdAt)}</Typography></TableCell>
                  <TableCell>{o.customer ? <>{o.customer.name}<Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>{o.customer.mobile}</Typography></> : 'Not registered'}</TableCell>
                  <TableCell>{o.lines.map((l, i) => <Typography key={i} variant="body2">{l.title}{l.design ? `, ${l.design}` : ''}{l.qty ? ' x ' + l.qty : ''}
                    {l.pages > 0 && <Typography component="span" variant="caption" sx={{ color: 'text.secondary' }}> · design{l.pages > 1 ? `, ${l.pages} pages` : ''}{l.photos ? `, ${l.photos} photo${l.photos > 1 ? 's' : ''}` : ''}</Typography>}</Typography>)}</TableCell>
                  {priced && <TableCell>{price(o)}</TableCell>}
                  <TableCell><StageChip stage={o.stage} />{screen.rowNote && <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>{screen.rowNote(o)}</Typography>}</TableCell>
                </TableRow>))}</TableBody>
            </Table>
          </TableContainer>}
          {data?.nextBefore && <Box><Button onClick={() => load(data.nextBefore)} disabled={loading}>Show older orders</Button></Box>}
        </Stack>
      </SurfaceCard>
    </PageContainer>
  );
}

function CartOrder({ orderUuid, onBack, onChanged }) {
  const { title, Facts, Steps } = useContext(Screen);
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async (signal) => {
    try {
      const { data } = await api.get(`${BASE}/${encodeURIComponent(orderUuid)}`, { signal, timeout: 15000 });
      setOrder(data);
      return true;
    } catch (err) {
      if (!signal?.aborted) setError(message(err, 'The order could not be loaded. Try again.'));
      return false;
    }
  }, [orderUuid]);
  useEffect(() => { const c = new AbortController(); void load(c.signal); return () => c.abort(); }, [load]);

  const back = <Button onClick={onBack}>Back to all orders</Button>;
  if (!order) {
    return <PageContainer title="Cart order" breadcrumb={['Workspace', title]} actions={back}>
      {error ? <Alert severity="warning" action={<Button onClick={() => { setError(''); void load(); }}>Retry</Button>}>{error}</Alert> : <CircularProgress size={24} aria-label="Loading order" />}
    </PageContainer>;
  }
  const wa = whatsappLink(order);
  const saved = (data) => { setOrder(data); onChanged(); };
  return (
    <PageContainer title={order.orderNumber} breadcrumb={['Workspace', title]} actions={back}>
      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1fr) 340px' }, alignItems: 'start' }}>
        <Stack sx={{ gap: 3, order: { xs: 2, lg: 1 }, minWidth: 0 }}>
          {order.lines.map((line, i) => <OrderLine key={line.cartItemUuid || i} line={line} number={i + 1} order={order} onSaved={saved} />)}
        </Stack>
        <Stack sx={{ gap: 3, order: { xs: 1, lg: 2 } }}>
          <SurfaceCard>
            <Stack sx={{ gap: 1 }}>
              <Typography variant="h6">{order.customer?.name || 'Not registered'}</Typography>
              {order.customer?.mobile ? <Link href={'tel:+91' + order.customer.mobile}>{order.customer.mobile}</Link>
                : <Typography sx={{ color: 'text.secondary' }}>The customer did not leave a mobile number. Match the order number with your WhatsApp messages.</Typography>}
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>Ordered {when(order.createdAt)}</Typography>
              {order.estimate !== undefined && <Typography>Estimate: {price(order)}</Typography>}
              {Facts && <Facts order={order} />}
              {order.notes && <Typography sx={{ whiteSpace: 'pre-wrap' }}>Order note: {order.notes}</Typography>}
              {wa && <Button variant="contained" color="success" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp customer</Button>}
            </Stack>
          </SurfaceCard>
          {Steps && <Steps order={order} reload={load} onSaved={saved} />}
          <Progress order={order} reload={load} onSaved={saved} />
        </Stack>
      </Box>
    </PageContainer>
  );
}

function Progress({ order, onSaved, reload }) {
  const { stages, isLocked, progressHint } = useContext(Screen);
  const hint = progressHint?.(order);
  const [stage, setStage] = useState(order.stage);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setStage(order.stage), [order.stage]);
  const locked = (key) => key !== order.stage && (!order.canCancel && [key, order.stage].includes('cancelled') || Boolean(isLocked?.(key, order)));
  async function save() {
    if (stage === 'cancelled' && order.stage !== 'cancelled' && !window.confirm(`Cancel order ${order.orderNumber}?`)) return;
    setBusy(true); setError('');
    try {
      const { data } = await api.patch(`${BASE}/${order.orderUuid}`, { from: order.stage, stage, note }, { timeout: 15000 });
      setNote(''); onSaved(data);
    } catch (err) {
      setError(message(err, 'Not saved. Try again.'));
      if (err.response?.status === 409) await reload();
    } finally { setBusy(false); }
  }
  return (
    <SurfaceCard>
      <Stack sx={{ gap: 2 }}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}><Typography variant="h6">Progress</Typography><StageChip stage={order.stage} /></Stack>
        {order.misOrder ? <Typography variant="body2" color="text.secondary">This is MIS order {order.misOrder}. Change its progress, bill and payment in MIS; it shows here within a minute.</Typography> : <><TextField select size="small" label="Stage" value={stage} onChange={(e) => setStage(e.target.value)}>
          {stages.map(([key, label]) => <MenuItem key={key} value={key} disabled={locked(key)}>{label}</MenuItem>)}
        </TextField>
        {hint && <Typography variant="body2" color="text.secondary">{hint}</Typography>}</>}
        <TextField size="small" label="Note for the team (optional)" multiline minRows={2} value={note} onChange={(e) => setNote(e.target.value)} slotProps={{ htmlInput: { maxLength: 500 } }} />
        {error && <Alert severity="warning">{error}</Alert>}
        <Button variant="contained" onClick={save} disabled={busy || (stage === order.stage && !note.trim())}>Save</Button>
        {order.history.length > 0 && <Divider />}
        {[...order.history].reverse().map((h, i) => (
          <Box key={i}><Typography variant="body2" sx={{ fontWeight: 600 }}>{stageLabel(h.stage)}</Typography>
            {h.note && <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{h.note}</Typography>}
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>{h.by} · {when(h.at)}</Typography></Box>))}
      </Stack>
    </SurfaceCard>
  );
}

function OrderLine({ line, number, order, onSaved }) {
  const design = useMemo(() => designOf(line), [line]);
  return (
    <SurfaceCard>
      <Stack sx={{ gap: 2 }}>
        <Box>
          <Typography variant="h6">{number}. {line.title}</Typography>
          {!line.website && <Typography sx={{ color: 'text.secondary' }}>{lineDetails(line)}</Typography>}
          {line.priceOnRequest !== undefined && <Typography variant="body2">{line.priceOnRequest ? 'Price to confirm' : line.website && !line.estimate ? 'Free' : rupees(line.estimate)}</Typography>}
        </Box>
        {line.design && <Stack direction="row" sx={{ gap: 2, alignItems: 'center' }}>
          <Link href={line.design.image} target="_blank" rel="noopener noreferrer"><Box component="img" src={line.design.image.replace('/image/upload/', '/image/upload/c_limit,w_240,q_auto,f_auto/')} alt="The design the customer chose. Opens full size." sx={{ display: 'block', width: 96, height: 96, objectFit: 'contain', bgcolor: 'grey.100', borderRadius: 1 }} /></Link>
          <Box><Typography variant="caption" sx={{ color: 'text.secondary' }}>Design the customer chose</Typography><Typography sx={{ fontWeight: 600 }}>{line.design.label}</Typography></Box>
        </Stack>}
        {line.website ? <WebsiteLine order={order} line={line} onSaved={onSaved} /> : design ? <Design design={design} line={line} /> : <Typography sx={{ color: 'text.secondary' }}>{line.design ? 'The customer did not add wording for this item.' : 'The customer did not add a design or wording for this item.'}</Typography>}
      </Stack>
    </SurfaceCard>
  );
}

function Design({ design, line }) {
  const { LineExtra } = useContext(Screen);
  const { doc, wording } = design;
  const [open, setOpen] = useState(null);
  const [copied, setCopied] = useState('');
  const aspect = usePageAspect(line.images, line.options);
  const fonts = useMemo(() => FONTS.filter((f) => f.script === (doc.language === 'en' ? 'latin' : 'devanagari')).map((f) => f.family), [doc.language]);
  usePreviewFonts(fonts);
  const photos = useMemo(() => Object.fromEntries(line.photos.map((p) => [p.assetUuid, p])), [line.photos]);
  const fontOf = useCallback((b) => (fonts.includes(b?.font) ? b.font : fonts[0]), [fonts]);
  const page = { doc, images: line.images, photos, aspect, fontOf };
  const copy = async () => {
    try { await navigator.clipboard.writeText(wordingText(design)); setCopied('Copied'); } catch { setCopied('Select the text to copy it'); }
  };
  return <>
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
      {doc.pages.map((_, i) => (
        <Box key={i} component="button" type="button" onClick={() => setOpen(i)} aria-label={`Open page ${i + 1}`}
          sx={{ width: aspect > 1.3 ? 340 : 230, maxWidth: '100%', p: 0, border: '1px solid', borderColor: 'divider', borderRadius: 1, overflow: 'hidden', bgcolor: 'transparent', cursor: 'zoom-in', font: 'inherit', textAlign: 'inherit' }}>
          <PrintPage {...page} index={i} small={false} />
          <Typography variant="caption" sx={{ display: 'block', textAlign: 'center', py: 0.5 }}>Page {i + 1}</Typography>
        </Box>))}
    </Box>
    {wording.length > 0 && <Box>
      <Stack direction="row" sx={{ gap: 1, alignItems: 'center' }}><Typography sx={{ fontWeight: 600 }}>Wording ({design.language})</Typography><Button size="small" onClick={copy}>Copy all</Button><Typography role="status" variant="caption">{copied}</Typography></Stack>
      {wording.map((w) => <Box key={w.key} sx={{ py: 0.75 }}>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>{[w.label, w.page ? 'page ' + w.page : 'not placed on the design', w.font].filter(Boolean).join(' · ')}</Typography>
        <Typography lang={doc.language} sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{w.text}</Typography></Box>)}
    </Box>}
    {design.notes && <Alert severity="info" sx={{ whiteSpace: 'pre-wrap' }}><strong>Note for the designer:</strong> {design.notes}</Alert>}
    {LineExtra && <LineExtra line={line} page={page} onOpenPage={setOpen} />}
    {line.photos.length > 0 && <Box>
      <Typography gutterBottom sx={{ fontWeight: 600 }}>Customer photos</Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>{line.photos.map((p, i) => (
        <Box key={p.assetUuid} sx={{ width: 130 }}>
          <Box component="img" src={p.url.replace('/image/upload/', '/image/upload/c_limit,w_300,q_auto,f_auto/')} alt={p.name || `Photo ${i + 1}`} loading="lazy"
            sx={{ display: 'block', width: 130, height: 130, objectFit: 'contain', bgcolor: 'grey.100', borderRadius: 1 }} />
          <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>{p.width} x {p.height} px</Typography>
          <Link variant="body2" href={downloadUrl(p.url)} target="_blank" rel="noopener noreferrer">Download</Link>
        </Box>))}</Box>
    </Box>}
    <Dialog open={open !== null} onClose={() => setOpen(null)} maxWidth={false}>
      <DialogTitle>{line.title} · page {(open ?? 0) + 1}</DialogTitle>
      <DialogContent>
        <Box sx={{ width: `min(80vw, ${Math.round(74 * aspect)}vh)` }}>{open !== null && <PrintPage {...page} index={open} small={false} />}</Box>
        <Stack direction="row" sx={{ gap: 1, justifyContent: 'center', mt: 2 }}>
          {doc.pages.length > 1 && doc.pages.map((_, i) => <Button key={i} size="small" variant={i === open ? 'contained' : 'text'} onClick={() => setOpen(i)}>Page {i + 1}</Button>)}
          <Button size="small" onClick={() => setOpen(null)}>Close</Button>
        </Stack>
      </DialogContent>
    </Dialog>
  </>;
}
