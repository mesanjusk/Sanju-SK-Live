import { useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Link, Stack, Switch, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import api from '../../../api';
import { PageContainer, SurfaceCard } from '../../../components/admin/AdminUiKit';
import { BASE, Field, Loading, download, errorText, money, useLoad, when } from './kit';

const COLOR = { waiting: 'error', proposed: 'warning', corrected: 'info', confirmed: 'success' };

function Decide({ row, canApprove, onClose, onSaved }) {
  const [price, setPrice] = useState(String(row.review?.correctedSource ?? row.suggestedSource ?? '')), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const send = async (decision) => { setBusy(true); setError(''); try { await api.post(`${BASE}/prices/${row.productUuid}`, { decision, fingerprint: row.fingerprint, correctedSource: price, note }); onSaved(); } catch (e) { setError(errorText(e)); setBusy(false); } };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm"><DialogTitle>{row.code || row.title}</DialogTitle>
      <DialogContent dividers><Stack sx={{ gap: 2 }}>
        <Typography>{row.reason || 'No problem was found with this price.'}</Typography>
        <Table size="small"><TableBody><TableRow><TableCell>Price in MIS</TableCell><TableCell>{money(row.sourcePrice)} {row.sourceUnit}</TableCell></TableRow><TableRow><TableCell>Price for customers from that</TableCell><TableCell>{money(row.displayPrice)} {row.displayUnit}</TableCell></TableRow><TableRow><TableCell>How it is worked out</TableCell><TableCell>{row.conversion}</TableCell></TableRow><TableRow><TableCell>Shown on the website now</TableCell><TableCell>{row.shownNow == null ? 'Ask for price' : money(row.shownNow)}</TableCell></TableRow></TableBody></Table>
        {row.canCorrect ? <><Field label="Correct MIS price for one card (₹)" value={price} onChange={setPrice} slotProps={{ htmlInput: { inputMode: 'decimal' } }} /><Typography variant="body2" color="text.secondary">This does not change MIS. The website uses your price until the MIS price itself changes, then checks it again. Please correct MIS too.</Typography></> : <Typography>Correct this price in MIS. The website picks it up within a minute.</Typography>}
        <Field label="Note" max={300} value={note} onChange={setNote} />
        {!canApprove && <Alert severity="info">You can propose a price. An administrator approves it.</Alert>}
        {error && <Alert severity="warning">{error}</Alert>}
        {row.review?.at && <Typography variant="body2" color="text.secondary">Last decision by {row.review.by}, {when(row.review.at)}{row.review.note ? `: ${row.review.note}` : ''}</Typography>}
      </Stack></DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}><Button onClick={onClose}>Cancel</Button>{canApprove && ['confirmed', 'corrected'].includes(row.state) && <Button disabled={busy} onClick={() => send('reopened')}>Check again</Button>}{canApprove && <Button disabled={busy} onClick={() => send('confirmed')}>MIS price is right</Button>}{row.canCorrect && <Button variant="contained" disabled={busy || !(Number(price) > 0)} onClick={() => send(canApprove ? 'corrected' : 'proposed')}>{canApprove ? 'Use corrected price' : 'Propose this price'}</Button>}</DialogActions></Dialog>
  );
}

export default function PriceCheck() {
  const [all, setAll] = useState(false), [open, setOpen] = useState(null), [note, setNote] = useState('');
  const s = useLoad(() => api.get(BASE + '/prices', { params: all ? { all: 1 } : {} }), String(all)), d = s.data;
  return (
    <PageContainer title="Price check" breadcrumb={['Workspace', 'Shop front']} actions={<Button onClick={() => download(BASE + '/prices.csv', 'price-check.csv').catch((e) => setNote(errorText(e, 'The file could not be made.')))}>Download report (CSV)</Button>}>
      <SurfaceCard sx={{ p: { xs: 2, md: 3 } }}><Stack sx={{ gap: 2 }}>
        <Typography>Prices come from MIS and are never changed automatically. This list shows prices that look wrong, for example a price for 100 cards typed as the price of one. A person decides each one.</Typography>
        {note && <Alert onClose={() => setNote('')}>{note}</Alert>}
        <Loading state={s}>
          <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', alignItems: 'center' }}><Chip label={`${d?.checked} checked`} /><Chip color={d?.waiting ? 'error' : 'success'} label={`${d?.waiting} to decide`} /><Chip label={`${d?.missing} without a price in MIS`} /><FormControlLabel control={<Switch checked={all} onChange={(e) => setAll(e.target.checked)} />} label="Show every product" /></Stack>
          {d?.waiting > 0 && <Alert severity={d.hold ? 'info' : 'warning'}>{d.hold ? 'Until you decide, customers see “Ask for price” for these.' : 'Customers can see these prices now. You can hold them back in Shop settings.'}</Alert>}
          {d?.rows.length === 0 && <Typography>Nothing looks wrong.</Typography>}
          <TableContainer><Table size="small"><TableHead><TableRow><TableCell>Product</TableCell><TableCell>Price in MIS</TableCell><TableCell>For customers</TableCell><TableCell>Possible problem</TableCell><TableCell>Suggested MIS price</TableCell><TableCell>Status</TableCell><TableCell /></TableRow></TableHead>
            <TableBody>{d?.rows.map((r) => <TableRow key={r.productUuid} sx={{ verticalAlign: 'top' }}><TableCell>{r.url ? <Link href={r.url} target="_blank">{r.code || r.title}</Link> : r.code || r.title}</TableCell><TableCell>{money(r.sourcePrice)}</TableCell><TableCell>{money(r.displayPrice)}</TableCell><TableCell sx={{ maxWidth: 320 }}>{r.reason}</TableCell><TableCell>{r.suggestedSource ? money(r.suggestedSource) : ''}</TableCell><TableCell>{r.statusLabel && <Chip size="small" label={r.statusLabel} color={COLOR[r.state] || 'default'} />}</TableCell><TableCell><Button size="small" onClick={() => setOpen(r)}>{['waiting', 'proposed'].includes(r.state) ? 'Decide' : 'Open'}</Button></TableCell></TableRow>)}</TableBody></Table></TableContainer>
        </Loading></Stack></SurfaceCard>
      {open && <Decide row={open} canApprove={d.canApprove} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); setNote('Saved. The website updates within a minute.'); s.reload(); }} />}
      <Box />
    </PageContainer>
  );
}
