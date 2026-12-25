import { useState } from 'react';
import { Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Link, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import api from '../../../api';
import { PageContainer, SurfaceCard } from '../../../components/admin/AdminUiKit';
import { BASE, Field, Loading, Pager, errorText, fromPaise, rupees, toPaise, useLoad, when } from './kit';

function Approve({ q, onClose, onSaved }) {
  const [price, setPrice] = useState(fromPaise(q.finalPaise ?? q.estimatePaise)), [note, setNote] = useState(q.note || ''), [days, setDays] = useState('7'), [link, setLink] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const paise = toPaise(price), expired = new Date(q.validUntil) < new Date();
  const run = (fn) => async () => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(errorText(e)); } setBusy(false); };
  const save = run(async () => { await api.post(`${BASE}/quotations/${q.id}/approve`, { finalPaise: paise, note, validDays: days }); onSaved(); });
  const share = run(async () => { const { data } = await api.post(`${BASE}/quotations/${q.id}/link`); setLink(window.location.origin + data.link); });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm"><DialogTitle>{q.number}</DialogTitle><DialogContent dividers><Stack sx={{ gap: 2 }}>
      <Typography>{q.product.name}, {q.qty.toLocaleString('en-IN')} pieces{q.contact?.name ? `, for ${q.contact.name}` : ''}</Typography>
      <Table size="small"><TableBody>{q.lines.map((l, i) => <TableRow key={i}><TableCell>{l.label}<Typography variant="body2" color="text.secondary">{l.detail}</Typography></TableCell><TableCell align="right">{rupees(l.paise)}</TableCell></TableRow>)}{q.toQuote.map((t) => <TableRow key={t}><TableCell>{t}</TableCell><TableCell align="right">To be priced</TableCell></TableRow>)}<TableRow><TableCell><b>Website estimate</b></TableCell><TableCell align="right"><b>{rupees(q.estimatePaise)}</b></TableCell></TableRow></TableBody></Table>
      <Field label="Final amount (₹)" value={price} onChange={setPrice} error={Number.isNaN(paise)} slotProps={{ htmlInput: { inputMode: 'decimal' } }} /><Field label="Valid for how many days" type="number" value={days} onChange={setDays} /><Field label="Note printed on the quotation" multiline minRows={2} max={500} value={note} onChange={setNote} />
      {q.status === 'approved' && <Alert severity={expired ? 'warning' : 'success'}>Final amount {rupees(q.finalPaise)} set by {q.approvedBy}, {when(q.approvedAt)}.{expired ? ' It has expired.' : ''}</Alert>}
      {link && <Alert severity="info" action={<Button onClick={() => navigator.clipboard.writeText(link)}>Copy</Button>}><Link href={link} target="_blank" sx={{ overflowWrap: 'anywhere' }}>{link}</Link><br />The customer’s earlier link has stopped working. Send this one.</Alert>}
      {error && <Alert severity="warning">{error}</Alert>}</Stack></DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}><Button onClick={onClose}>Close</Button><Button disabled={busy} onClick={share}>Make a new PDF link</Button><Button variant="contained" disabled={busy || !(paise >= 100)} onClick={save}>{q.status === 'approved' ? 'Update final amount' : 'Set final amount'}</Button></DialogActions></Dialog>
  );
}
export default function Quotations() {
  const [filter, setFilter] = useState({ search: '', status: '', page: 1 }), [typed, setTyped] = useState(''), [open, setOpen] = useState(null);
  const s = useLoad(() => api.post(BASE + '/quotations/list', filter), JSON.stringify(filter)), d = s.data;
  return (
    <PageContainer title="Quotations" breadcrumb={['Workspace', 'Shop tools']}><SurfaceCard sx={{ p: { xs: 2, md: 3 } }}><Stack sx={{ gap: 2 }}>
      <Typography color="text.secondary">Customers make these on product pages. The PDF says “Estimate” until you set the final amount.</Typography>
      <Stack component="form" direction="row" sx={{ gap: 1, flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); setFilter({ ...filter, search: typed, page: 1 }); }}><Field label="Number, name, mobile or card" sx={{ maxWidth: 280 }} value={typed} onChange={setTyped} /><Button type="submit">Search</Button>{[['', 'All'], ['estimate', 'Estimates'], ['approved', 'Final']].map(([k, l]) => <Chip key={k} label={l} variant={filter.status === k ? 'filled' : 'outlined'} onClick={() => setFilter({ ...filter, status: k, page: 1 })} />)}</Stack>
      <Loading state={s}>{d?.quotations.length === 0 && <Typography>No quotations yet.</Typography>}<TableContainer><Table size="small"><TableHead><TableRow><TableCell>Number</TableCell><TableCell>Customer</TableCell><TableCell>Product</TableCell><TableCell align="right">Estimate</TableCell><TableCell align="right">Final</TableCell><TableCell>Valid until</TableCell><TableCell /></TableRow></TableHead><TableBody>{d?.quotations.map((q) => <TableRow key={q.id}><TableCell>{q.number}<Typography variant="body2" color="text.secondary">{when(q.createdAt)}</Typography></TableCell><TableCell>{q.contact?.name}<Typography variant="body2" color="text.secondary">{q.contact?.mobile}</Typography></TableCell><TableCell>{q.product.name}, {q.qty}</TableCell><TableCell align="right">{rupees(q.estimatePaise)}</TableCell><TableCell align="right">{q.finalPaise != null ? rupees(q.finalPaise) : ''}</TableCell><TableCell>{when(q.validUntil)}</TableCell><TableCell><Button size="small" onClick={() => setOpen(q)}>Open</Button></TableCell></TableRow>)}</TableBody></Table></TableContainer><Pager page={d?.page} pages={d?.pages} onPage={(page) => setFilter({ ...filter, page })} /></Loading>
    </Stack></SurfaceCard>{open && <Approve q={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); s.reload(); }} />}</PageContainer>
  );
}
