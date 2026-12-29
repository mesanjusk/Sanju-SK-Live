// Price, approval, payment and proof for one website request. The steps are
// checked again on the server (platform/storefront/journey.js).
import { useState } from 'react';
import { Alert, Box, Button, Divider, Link, MenuItem, Stack, TextField, Typography } from '@mui/material';
import api from '../../../api';
import MediaLibraryPicker from '../../../components/MediaLibraryPicker';
import { SurfaceCard } from '../../../components/admin/AdminUiKit';
import { errorText, fromPaise, rupees, toPaise, when } from './kit';

const METHODS = [['upi', 'UPI'], ['cash', 'Cash'], ['bank', 'Bank transfer'], ['card', 'Card'], ['other', 'Other']];
export default function CartJourney({ order, finance, onSaved, reload }) {
  const [price, setPrice] = useState(fromPaise(order.finalPaise ?? (order.misAmount > 0 ? Math.round(order.misAmount * 100) : order.estimate && !order.needsQuote ? Math.round(order.estimate * 100) : null))), [advance, setAdvance] = useState(fromPaise(order.advancePaise)), [pay, setPay] = useState({ amount: '', method: 'upi', reference: '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [proof, setProof] = useState(null), [copied, setCopied] = useState(false), [day, setDay] = useState(order.promisedOn);
  const run = async (body) => { setBusy(true); setError(''); try { const { data } = await api.post(`/api/workspace/cart-orders/${order.orderUuid}/journey`, body); onSaved(data); return true; } catch (e) { setError(errorText(e)); if (e.response?.status === 409) await reload(); return false; } finally { setBusy(false); } };
  const j = order.journey, confirmed = ['order_confirmed', 'payment_received', 'in_production'].includes(j), paid = (order.payments || []).reduce((n, p) => n + p.paise, 0), balance = (order.finalPaise || 0) - paid;
  const link = order.link ? window.location.origin + order.link : '';
  const asked = [...order.approvals].reverse().find((a) => a.decision === 'changes');
  if (order.stage === 'cancelled') return null;
  return (
    <SurfaceCard><Stack sx={{ gap: 2 }}>
      <Box><Typography variant="h6">{order.journeyLabel}</Typography>{order.needsLegacyCheck && <Typography variant="body2" color="text.secondary">Placed before price approval was added, so it counts as confirmed.</Typography>}</Box>
      {asked && <Alert severity="warning">{asked.kind === 'proof' ? 'Changes asked on the proof' : 'Changes asked on the price'}, {when(asked.at)}{asked.note ? `: ${asked.note}` : ''}</Alert>}
      {error && <Alert severity="warning">{error}</Alert>}
      {finance && !confirmed && <>
        <Stack direction="row" sx={{ gap: 1 }}><TextField size="small" label="Final price (₹)" value={price} onChange={(e) => setPrice(e.target.value)} error={Number.isNaN(toPaise(price))} /><TextField size="small" label="Advance (₹)" value={advance} onChange={(e) => setAdvance(e.target.value)} error={Number.isNaN(toPaise(advance))} /></Stack>
        <Button variant={order.finalPaise == null ? 'contained' : 'outlined'} disabled={busy || !(toPaise(price) > 0)} onClick={() => run({ action: 'quote', finalPaise: toPaise(price), advancePaise: toPaise(advance) || null })}>{order.finalPaise == null ? 'Set final price' : 'Change final price'}</Button>
        {j === 'quotation_sent' && <Button variant="outlined" disabled={busy} onClick={() => run({ action: 'approve' })}>Customer approved by phone or in the shop</Button>}
        {j === 'quotation_approved' && <Button variant="contained" disabled={busy} onClick={() => run({ action: 'confirm' })}>Confirm the order</Button>}
      </>}
      {finance && link && <Box><Typography variant="body2" color="text.secondary">The customer sees the price, approves it and follows progress here. Send it on WhatsApp.</Typography><Stack direction="row" sx={{ gap: 1 }}><Button size="small" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { window.prompt('Copy this link', link); } }}>{copied ? 'Link copied' : 'Copy customer link'}</Button><Button size="small" component={Link} href={link} target="_blank">Open it</Button></Stack></Box>}
      {finance && confirmed && order.finalPaise != null && <><Divider /><Typography>Final price {rupees(order.finalPaise)}{order.misOrder && !paid ? `. Payments are recorded on MIS order ${order.misOrder}.` : `, received ${rupees(paid)}, balance ${rupees(balance)}`}</Typography>
        {order.payments.map((p, i) => <Typography key={i} variant="body2" color="text.secondary">{rupees(p.paise)} by {METHODS.find(([k]) => k === p.method)?.[1]}{p.reference ? `, ${p.reference}` : ''}, {when(p.at)}</Typography>)}
        {balance > 0 && !order.misOrder && <Stack sx={{ gap: 1 }}><Stack direction="row" sx={{ gap: 1 }}><TextField size="small" label="Amount received (₹)" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /><TextField select size="small" label="By" sx={{ minWidth: 110 }} value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{METHODS.map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}</TextField></Stack><TextField size="small" label="Reference" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /><Button variant="outlined" disabled={busy || !(toPaise(pay.amount) > 0)} onClick={async () => { if (await run({ action: 'payment', paise: toPaise(pay.amount), method: pay.method, reference: pay.reference })) setPay({ amount: '', method: pay.method, reference: '' }); }}>Record payment</Button></Stack>}
        {j !== 'in_production' && !order.misOrder && <Button variant="contained" disabled={busy} onClick={() => run({ action: 'produce' })}>Send to production</Button>}</>}
      <Divider />
      <Box><Typography fontWeight={600}>Proof</Typography>{order.proof ? <Typography variant="body2">Proof {order.proof.version}, {when(order.proof.sentAt)}: {order.proof.decision === 'approved' ? 'approved by the customer' : order.proof.decision === 'changes' ? 'changes asked' : 'waiting for the customer'}. <Link href={order.proof.url} target="_blank" rel="noopener noreferrer">Open</Link></Typography> : <Typography variant="body2" color="text.secondary">No proof sent yet.</Typography>}
        <MediaLibraryPicker onSelect={setProof} />{proof && <Stack direction="row" sx={{ gap: 1, alignItems: 'center' }}><Box component="img" src={proof.originalUrl.replace('/image/upload/', '/image/upload/c_limit,w_200,q_auto,f_auto/')} alt="" sx={{ width: 90 }} /><Button variant="contained" size="small" disabled={busy} onClick={async () => { if (await run({ action: 'proof', url: proof.originalUrl })) setProof(null); }}>Put this proof on the customer’s page</Button></Stack>}</Box>
      {finance && <Stack direction="row" sx={{ gap: 1 }}><TextField type="date" size="small" label="Promised for" value={day} onChange={(e) => setDay(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} /><Button disabled={busy || day === order.promisedOn} onClick={() => run({ action: 'promise', promisedOn: day })}>Save date</Button></Stack>}
    </Stack></SurfaceCard>
  );
}
