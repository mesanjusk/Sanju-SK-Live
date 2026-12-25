import { useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Drawer, Link, MenuItem, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material';
import api from '../../../api';
import { PageContainer, SurfaceCard } from '../../../components/admin/AdminUiKit';
import { BASE, Field, Loading, Pager, dayText, errorText, rupees, useLoad, when } from './kit';

const COLOR = { new: 'error', order_confirmed: 'success', converted: 'success', lost: 'default', approval_pending: 'warning', follow_up: 'warning' };
const local = (iso) => { if (!iso) return ''; const d = new Date(new Date(iso).getTime() + 330 * 60000); return d.toISOString().slice(0, 16); };
const waLink = (l, text) => (l.phone ? `https://wa.me/${l.phone.replace(/\D/g, '').replace(/^(\d{10})$/, '91$1')}?text=${encodeURIComponent(text)}` : '');

function Lead({ lead, stages, staff, isAdmin, onClose, onChange }) {
  const [note, setNote] = useState(''), [remind, setRemind] = useState(local(lead.followUpAt)), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { setRemind(local(lead.followUpAt)); }, [lead]);
  const save = async (change) => { setBusy(true); setError(''); try { const { data } = await api.patch(`${BASE}/leads/${lead.id}`, { from: lead.stage, ...change }); setNote(''); onChange(data); } catch (e) { setError(errorText(e)); if (e.response?.status === 409) onChange(null); } setBusy(false); };
  const facts = [['City', lead.city], ['Wedding date', dayText(lead.weddingDate)], ['Needed by', dayText(lead.deliveryDate)], ['Quantity', lead.quantity], ['Budget', lead.budget], ['Website estimate', lead.estimatePaise ? rupees(lead.estimatePaise) : ''], ['Came from', [lead.source, lead.attribution.source !== 'direct' && lead.attribution.source, lead.attribution.campaign].filter(Boolean).join(', ')], ['Reminders on WhatsApp', lead.consent ? 'Customer agreed' : 'Not agreed'], ['Enquiries', lead.enquiryCount > 1 ? lead.enquiryCount : '']].filter(([, v]) => v);
  return (
    <Stack sx={{ width: { xs: '100vw', sm: 460 }, p: 3, gap: 2 }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between' }}><Box><Typography variant="h6">{lead.name || 'No name'}</Typography>{lead.phone && <Link href={'tel:+' + lead.phone.replace(/\D/g, '').replace(/^(\d{10})$/, '91$1')}>{lead.phone}</Link>}</Box><Button onClick={onClose}>Close</Button></Stack>
      {lead.phone && <Button variant="contained" color="success" href={waLink(lead, `Hello ${lead.name || ''}, this is SANJU SK Digital about your enquiry${lead.products[0]?.title ? ` for ${lead.products[0].title}` : ''}.`.replace(' ,', ','))} target="_blank" rel="noopener noreferrer">Reply on WhatsApp</Button>}
      {!lead.consent && <Typography variant="body2" color="text.secondary">Answer their enquiry, but do not send offers or repeated reminders: they have not agreed to them.</Typography>}
      <Stack sx={{ gap: 1.5 }}>
        <TextField select size="small" label="Stage" disabled={busy} value={lead.stage} onChange={(e) => save({ stage: e.target.value })}>{Object.entries(stages).map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}</TextField>
        <TextField select size="small" label="Given to" disabled={busy} value={lead.assignedTo} onChange={(e) => save({ assignedTo: e.target.value })}><MenuItem value="">Nobody</MenuItem>{staff.map((u) => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}{lead.assignedTo && !staff.some((u) => u.id === lead.assignedTo) && <MenuItem value={lead.assignedTo}>Former team member</MenuItem>}</TextField>
        <Stack direction="row" sx={{ gap: 1 }}><TextField type="datetime-local" size="small" fullWidth label="Remind me (India time)" value={remind} onChange={(e) => setRemind(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} /><Button disabled={busy || remind === local(lead.followUpAt)} onClick={() => save({ followUpAt: remind ? remind + ':00+05:30' : '' })}>Set</Button></Stack>
        <Field label="Note" multiline minRows={2} max={1000} value={note} onChange={setNote} /><Button variant="outlined" disabled={busy || !note.trim()} onClick={() => save({ note })}>Add note</Button>{error && <Alert severity="warning">{error}</Alert>}
      </Stack>
      {(lead.products.length > 0 || lead.productName) && <Box><Typography fontWeight={600}>Asked about</Typography>{lead.products.length ? lead.products.map((p) => <Typography key={p.productUuid || p.title}>{p.url ? <Link href={p.url} target="_blank">{p.title}</Link> : p.title}</Typography>) : <Typography>{lead.productName}</Typography>}</Box>}
      {lead.message && <Typography sx={{ whiteSpace: 'pre-wrap' }}>{lead.message}</Typography>}
      <Table size="small"><TableBody>{facts.map(([k, v]) => <TableRow key={k}><TableCell>{k}</TableCell><TableCell>{v}</TableCell></TableRow>)}</TableBody></Table>
      <Divider /><Typography fontWeight={600}>History</Typography>
      {lead.history.length ? lead.history.map((h, i) => <Box key={i}><Typography>{h.text}{h.type === 'reminder' && h.detail ? ` for ${when(h.detail)}` : ''}</Typography>{h.type !== 'reminder' && h.detail && <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{h.detail}</Typography>}<Typography variant="body2" color="text.secondary">{[h.by, when(h.at)].filter(Boolean).join(', ')}</Typography></Box>) : <Typography color="text.secondary">First enquiry {when(lead.createdAt)}</Typography>}
      {isAdmin && <Button color="error" disabled={busy} onClick={async () => { if (!window.confirm(`Delete the lead for ${lead.name || lead.phone}? Its history is lost and this cannot be undone. To keep a record, set the stage to Lost instead.`)) return; try { await api.delete('/api/leads/' + lead.dbId); onChange(null); onClose(); } catch (e) { setError(errorText(e)); } }}>Delete lead</Button>}
    </Stack>
  );
}

function AddLead({ onClose, onSaved }) {
  const [f, setF] = useState({ name: '', mobile: '', city: '', weddingDate: '', quantity: '', message: '' }), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF({ ...f, [k]: v });
  const save = async (e) => { e.preventDefault(); setBusy(true); try { await api.post(BASE + '/leads', f); onSaved(); } catch (x) { setError(errorText(x)); setBusy(false); } };
  return <Dialog open onClose={onClose} fullWidth maxWidth="sm" slotProps={{ paper: { component: 'form', onSubmit: save } }}><DialogTitle>Add a lead</DialogTitle><DialogContent dividers><Stack sx={{ gap: 1.5 }}><Field label="Name" required max={80} value={f.name} onChange={set('name')} /><Field label="Mobile number" required value={f.mobile} onChange={set('mobile')} /><Field label="City" value={f.city} onChange={set('city')} /><Field label="Wedding date" type="date" value={f.weddingDate} onChange={set('weddingDate')} /><Field label="Quantity" type="number" value={f.quantity} onChange={set('quantity')} /><Field label="What they need" multiline minRows={2} value={f.message} onChange={set('message')} />{error && <Alert severity="warning">{error}</Alert>}</Stack></DialogContent><DialogActions><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="contained" disabled={busy}>Add lead</Button></DialogActions></Dialog>;
}

export default function LeadPipeline({ isAdmin }) {
  const [filter, setFilter] = useState({ stage: '', search: '', assignedTo: '', due: false, page: 1 }), [typed, setTyped] = useState(''), [open, setOpen] = useState(null), [adding, setAdding] = useState(false);
  const s = useLoad(() => api.post(BASE + '/leads/list', filter), JSON.stringify(filter)), d = s.data, set = (c) => setFilter({ ...filter, page: 1, ...c });
  const all = Object.values(d?.counts || {}).reduce((a, b) => a + b, 0), lead = d?.leads.find((l) => l.id === open);
  return (
    <PageContainer title="Lead follow-up" breadcrumb={['Workspace', 'Shop tools']} actions={<Button variant="contained" onClick={() => setAdding(true)}>Add a lead</Button>}>
      <SurfaceCard sx={{ p: { xs: 2, md: 3 } }}><Stack sx={{ gap: 2 }}><Loading state={s}>
        {d?.dueCount > 0 && <Alert severity="warning" action={<Button onClick={() => set({ due: true, stage: '' })}>Show</Button>}>{d.dueCount} {d.dueCount === 1 ? 'reminder is' : 'reminders are'} due.</Alert>}
        <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}><Chip label={`All ${all}`} variant={filter.stage || filter.due ? 'outlined' : 'filled'} onClick={() => set({ stage: '', due: false })} /><Chip label="Due by tomorrow" variant={filter.due ? 'filled' : 'outlined'} onClick={() => set({ due: !filter.due, stage: '' })} />{Object.entries(d?.stages || {}).map(([k, l]) => <Chip key={k} label={`${l} ${d.counts[k]}`} color={COLOR[k] || 'default'} variant={filter.stage === k ? 'filled' : 'outlined'} onClick={() => set({ stage: k, due: false })} />)}</Stack>
        <Stack component="form" direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1.5 }} onSubmit={(e) => { e.preventDefault(); set({ search: typed.trim() }); }}><TextField size="small" label="Name, mobile, city or card" value={typed} onChange={(e) => setTyped(e.target.value)} /><TextField select size="small" label="Given to" sx={{ minWidth: 160 }} value={filter.assignedTo} onChange={(e) => set({ assignedTo: e.target.value })}><MenuItem value="">Anyone</MenuItem><MenuItem value="none">Nobody yet</MenuItem>{d?.staff.map((u) => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}</TextField><Button type="submit">Search</Button></Stack>
        {d?.leads.length === 0 && <Typography>No leads here.</Typography>}
        <TableContainer><Table size="small"><TableHead><TableRow><TableCell>Customer</TableCell><TableCell>Asked about</TableCell><TableCell>Wedding date</TableCell><TableCell>Stage</TableCell><TableCell>Given to</TableCell><TableCell>Reminder</TableCell><TableCell>Last change</TableCell></TableRow></TableHead><TableBody>{d?.leads.map((l) => <TableRow key={l.id} hover sx={{ cursor: 'pointer', verticalAlign: 'top' }} onClick={() => setOpen(l.id)}><TableCell><Link component="button" type="button" onClick={() => setOpen(l.id)}>{l.name || l.phone || 'No name'}</Link><Typography variant="body2" color="text.secondary">{[l.phone, l.city].filter(Boolean).join(', ')}</Typography></TableCell><TableCell>{l.products.slice(0, 2).map((p) => p.title).join(', ') || l.productName || l.message.slice(0, 60)}{l.quantity ? `, ${l.quantity} pieces` : ''}</TableCell><TableCell>{dayText(l.weddingDate)}</TableCell><TableCell><Chip size="small" label={d.stages[l.stage]} color={COLOR[l.stage] || 'default'} /></TableCell><TableCell>{d.staff.find((u) => u.id === l.assignedTo)?.name || ''}</TableCell><TableCell sx={{ color: l.followUpAt && new Date(l.followUpAt) < new Date() ? 'error.main' : undefined }}>{l.followUpAt ? when(l.followUpAt) : ''}</TableCell><TableCell>{when(l.updatedAt)}</TableCell></TableRow>)}</TableBody></Table></TableContainer>
        <Pager page={d?.page} pages={d?.pages} onPage={(page) => setFilter({ ...filter, page })} />
      </Loading></Stack></SurfaceCard>
      <Drawer anchor="right" open={Boolean(lead)} onClose={() => setOpen(null)}>{lead && <Lead key={lead.id} lead={lead} stages={d.stages} staff={d.staff} isAdmin={isAdmin} onClose={() => setOpen(null)} onChange={(next) => { if (next) s.setData({ ...d, leads: d.leads.map((l) => (l.id === next.id ? next : l)) }); else s.reload(); }} />}</Drawer>
      {adding && <AddLead onClose={() => setAdding(false)} onSaved={() => { setAdding(false); s.reload(); }} />}
    </PageContainer>
  );
}
