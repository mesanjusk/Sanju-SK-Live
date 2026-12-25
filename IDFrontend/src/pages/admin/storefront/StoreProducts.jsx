import { useEffect, useMemo, useState } from 'react';
import { Alert, Autocomplete, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Link, MenuItem, Stack, Switch, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material';
import api from '../../../api';
import MediaLibraryPicker from '../../../components/MediaLibraryPicker';
import { PageContainer, SurfaceCard } from '../../../components/admin/AdminUiKit';
import { BASE, Field, Loading, Pager, errorText, money, useLoad, when } from './kit';

const COLOR = { published: 'success', ready: 'info', needs_review: 'warning', incomplete: 'warning', out_of_stock: 'default', hidden: 'default', draft: 'default' };
const VISIBILITY = [['auto', 'Show when it is complete'], ['published', 'Published'], ['draft', 'Draft (not shown)'], ['hidden', 'Hidden']];

function AttributeFields({ defs, value, onChange }) {
  const set = (k, v) => onChange({ ...value, [k]: v });
  return (
    <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
      {defs.map((d) => (d.type === 'flag'
        ? <TextField key={d.key} select size="small" label={d.label} value={value[d.key] === undefined ? '' : String(value[d.key])} onChange={(e) => set(d.key, e.target.value === '' ? undefined : e.target.value === 'true')}><MenuItem value="">Not set</MenuItem><MenuItem value="true">Yes</MenuItem><MenuItem value="false">No</MenuItem></TextField>
        : d.type === 'number' ? <Field key={d.key} type="number" label={d.label} value={value[d.key]} onChange={(v) => set(d.key, v === '' ? undefined : Number(v))} />
          : <Autocomplete key={d.key} multiple freeSolo size="small" options={d.suggest || []} value={value[d.key] || []} onChange={(_e, v) => set(d.key, v)} renderInput={(p) => <TextField {...p} label={d.label} helperText={d.filter ? undefined : 'Shown on the page, not a filter'} />} />))}
    </Box>
  );
}
const clean = (attrs) => Object.fromEntries(Object.entries(attrs).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));

function EditProduct({ id, onClose, onSaved, canPublish }) {
  const s = useLoad(() => api.get(`${BASE}/products/${id}`), id), [f, setF] = useState(null), [images, setImages] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    if (!s.data) return;
    const d = s.data.details;
    setF({ name: d.name || '', description: d.description || '', badge: d.badge || '', visibility: d.visibility || 'auto', availability: d.availability || 'available', featured: Boolean(d.featured), minQty: d.minQty || '', sortOrder: d.sortOrder || '', videoUrl: d.videoUrl || '', deliveryNote: d.deliveryNote || '', attributes: d.attributes || {}, inclusions: (d.inclusions || []).join('\n'), exclusions: (d.exclusions || []).join('\n'), faqs: (d.faqs || []).map((q) => q.q + '\n' + q.a).join('\n\n') });
    setImages(d.images || []);
  }, [s.data]);
  const set = (k) => (v) => setF({ ...f, [k]: v });
  const save = async () => {
    setBusy(true); setError('');
    const lines = (t) => t.split('\n').map((x) => x.trim()).filter(Boolean);
    const { visibility, ...rest } = f, body = { ...rest, ...(canPublish ? { visibility } : {}), attributes: clean(f.attributes), inclusions: lines(f.inclusions), exclusions: lines(f.exclusions), faqs: f.faqs.split(/\n\s*\n/).map((b) => { const [q, ...a] = b.trim().split('\n'); return { q, a: a.join(' ') }; }).filter((x) => x.q && x.a) };
    try {
      await api.put(`${BASE}/products/${id}`, body);
      if (JSON.stringify(images) !== JSON.stringify(s.data.details.images || [])) await api.put(`${BASE}/products/${id}/images`, { images });
      onSaved();
    } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  const move = (i, by) => { const next = [...images], [x] = next.splice(i, 1); next.splice(i + by, 0, x); setImages(next); };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>{s.data?.product.name || 'Product'}</DialogTitle>
      <DialogContent dividers><Loading state={s}>{f && <Stack sx={{ gap: 2.5 }}>
        <Typography color="text.secondary">Name in MIS: {s.data.product.misName}. The price comes from MIS and cannot be changed here.</Typography>
        {s.data.product.problems.length > 0 && <Alert severity="info">{s.data.product.problems.join('. ')}</Alert>}
        <Box><Typography fontWeight={600}>Photos added on the website</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mt: 1 }}>{images.map((im, i) => (
            <Stack key={im.assetUuid} sx={{ width: 132, gap: 0.5 }}><Box component="img" src={im.url?.replace('/image/upload/', '/image/upload/c_limit,w_300,q_auto,f_auto/')} alt="" sx={{ width: 132, height: 165, objectFit: 'cover', bgcolor: 'grey.100' }} />
              <TextField select size="small" value={im.role || ''} aria-label="Which side" onChange={(e) => setImages(images.map((x, n) => (n === i ? { ...x, role: e.target.value } : x)))} slotProps={{ select: { displayEmpty: true } }}><MenuItem value="">Any side</MenuItem>{s.data.roles.map((r) => <MenuItem key={r} value={r}>{r[0].toUpperCase() + r.slice(1)}</MenuItem>)}</TextField>
              <Stack direction="row"><Button size="small" sx={{ minWidth: 0 }} disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move earlier">‹</Button><Button size="small" sx={{ minWidth: 0 }} disabled={i === images.length - 1} onClick={() => move(i, 1)} aria-label="Move later">›</Button><Button size="small" color="error" onClick={() => setImages(images.filter((_, n) => n !== i))}>Remove</Button></Stack></Stack>))}</Box>
          <MediaLibraryPicker onSelect={(a) => { if (!images.some((x) => x.assetUuid === a.assetUuid) && images.length < 12) setImages([...images, { assetUuid: a.assetUuid, url: a.originalUrl, role: '', alt: '' }]); }} />
          {s.data.product.images.some((x) => !x.assetUuid) && <Typography variant="body2" color="text.secondary">Photos from MIS are shown after these.</Typography>}</Box>
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          <Field label="Name on the website" max={90} value={f.name} onChange={set('name')} helperText="Leave empty to use the MIS name" />
          <TextField select size="small" label="Status" disabled={!canPublish} value={f.visibility} onChange={(e) => set('visibility')(e.target.value)}>{VISIBILITY.map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}</TextField>
          <TextField select size="small" label="Stock" value={f.availability} onChange={(e) => set('availability')(e.target.value)}><MenuItem value="available">Available</MenuItem><MenuItem value="out_of_stock">Out of stock</MenuItem></TextField>
          <Field label="Smallest order" type="number" value={f.minQty} onChange={set('minQty')} />
          <Field label="Label on the card" max={20} value={f.badge} onChange={set('badge')} />
          <Field label="Position (higher comes first)" type="number" value={f.sortOrder} onChange={set('sortOrder')} />
          <Field label="YouTube link" value={f.videoUrl} onChange={set('videoUrl')} />
          <Field label="Delivery note" max={200} value={f.deliveryNote} onChange={set('deliveryNote')} />
        </Box>
        <FormControlLabel control={<Switch checked={f.featured} onChange={(e) => set('featured')(e.target.checked)} />} label="Feature on the home page" />
        <Field label="Description" multiline minRows={3} max={4000} value={f.description} onChange={set('description')} />
        <Box><Typography fontWeight={600} gutterBottom>Details customers filter by</Typography><AttributeFields defs={s.data.attributes} value={f.attributes} onChange={set('attributes')} /></Box>
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}><Field label="Included, one per line" multiline minRows={3} value={f.inclusions} onChange={set('inclusions')} /><Field label="Not included, one per line" multiline minRows={3} value={f.exclusions} onChange={set('exclusions')} /></Box>
        <Field label="Questions and answers" multiline minRows={3} value={f.faqs} onChange={set('faqs')} helperText="Question on one line, answer on the next. Leave an empty line between questions." />
        {error && <Alert severity="warning">{error}</Alert>}</Stack>}</Loading></DialogContent>
      <DialogActions><Button onClick={onClose}>Cancel</Button><Button variant="contained" disabled={busy || !f} onClick={save}>{busy ? 'Saving…' : 'Save'}</Button></DialogActions>
    </Dialog>
  );
}

function BulkEdit({ ids, defs, onClose, onDone, canPublish }) {
  const [attributes, setAttributes] = useState({}), [f, setF] = useState({ visibility: '', availability: '', featured: '', minQty: '' }), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const change = { ...(Object.keys(clean(attributes)).length ? { attributes: clean(attributes) } : {}), ...(f.visibility ? { visibility: f.visibility } : {}), ...(f.availability ? { availability: f.availability } : {}), ...(f.featured ? { featured: f.featured === 'yes' } : {}), ...(f.minQty ? { minQty: f.minQty } : {}) };
  const save = async () => { setBusy(true); try { const { data } = await api.post(`${BASE}/products/bulk`, { ids, change }); onDone(data.changed); } catch (e) { setError(errorText(e)); setBusy(false); } };
  const pick = (k, label, options) => <TextField select size="small" label={label} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}><MenuItem value="">No change</MenuItem>{options.map(([v, l]) => <MenuItem key={v} value={v}>{l}</MenuItem>)}</TextField>;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md"><DialogTitle>Change {ids.length} products</DialogTitle>
      <DialogContent dividers><Stack sx={{ gap: 2 }}><Typography color="text.secondary">Only what you fill in here changes. You can undo the whole change afterwards. Prices are not affected.</Typography>
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>{canPublish && pick('visibility', 'Status', VISIBILITY)}{pick('availability', 'Stock', [['available', 'Available'], ['out_of_stock', 'Out of stock']])}{pick('featured', 'Home page', [['yes', 'Feature'], ['no', 'Do not feature']])}<Field label="Smallest order" type="number" value={f.minQty} onChange={(minQty) => setF({ ...f, minQty })} /></Box>
        <AttributeFields defs={defs} value={attributes} onChange={setAttributes} />{error && <Alert severity="warning">{error}</Alert>}</Stack></DialogContent>
      <DialogActions><Button onClick={onClose}>Cancel</Button><Button variant="contained" disabled={busy || !Object.keys(change).length} onClick={save}>{busy ? 'Saving…' : `Change ${ids.length} products`}</Button></DialogActions></Dialog>
  );
}

export default function StoreProducts({ canPublish, onNavigate }) {
  const [filter, setFilter] = useState({ q: '', category: '', state: '', photo: '', page: 1 }), [typed, setTyped] = useState(''), [picked, setPicked] = useState([]), [edit, setEdit] = useState(''), [bulk, setBulk] = useState(false), [note, setNote] = useState(''), [undo, setUndo] = useState(null);
  const s = useLoad(() => api.get(BASE + '/products', { params: filter }), JSON.stringify(filter)), d = s.data;
  const set = (change) => { setFilter({ ...filter, page: 1, ...change }); setPicked([]); };
  const chosen = useMemo(() => new Set(picked), [picked]);
  const loadUndo = async () => { try { setUndo((await api.get(BASE + '/batches')).data.batches); } catch (e) { setNote(errorText(e)); } };
  const done = (text) => { setEdit(''); setBulk(false); setPicked([]); setNote(text); s.reload(); };
  return (
    <PageContainer title="Shop catalogue" breadcrumb={['Workspace', 'Shop front']} actions={<Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}><Button variant="contained" onClick={() => onNavigate('store-photos')}>Add photos in bulk</Button><Button onClick={() => onNavigate('store-prices')}>Price check</Button><Button onClick={loadUndo}>Recent changes</Button></Stack>}>
      <SurfaceCard sx={{ p: { xs: 2, md: 3 } }}><Stack sx={{ gap: 2 }}>
        <Typography color="text.secondary">Products and prices come from MIS. Here you add what the website needs: photos, names, details and what to show.</Typography>
        {note && <Alert severity="success" onClose={() => setNote('')}>{note}</Alert>}
        <Loading state={s}>
          <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
            <Chip label={`All ${Object.values(d?.counts || {}).reduce((a, b) => a + b, 0)}`} variant={filter.state || filter.photo ? 'outlined' : 'filled'} onClick={() => set({ state: '', photo: '' })} />
            {Object.entries(d?.labels || {}).filter(([k]) => d.counts[k]).map(([k, label]) => <Chip key={k} label={`${label} ${d.counts[k]}`} color={COLOR[k]} variant={filter.state === k ? 'filled' : 'outlined'} onClick={() => set({ state: k, photo: '' })} />)}
            {d?.noPhoto > 0 && <Chip label={`No photo ${d.noPhoto}`} variant={filter.photo ? 'filled' : 'outlined'} onClick={() => set({ photo: 'none', state: '' })} />}
          </Stack>
          <Stack component="form" direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1.5 }} onSubmit={(e) => { e.preventDefault(); set({ q: typed.trim() }); }}>
            <TextField size="small" label="Number or name" value={typed} onChange={(e) => setTyped(e.target.value)} /><TextField select size="small" label="Category" sx={{ minWidth: 180 }} value={filter.category} onChange={(e) => set({ category: e.target.value })}><MenuItem value="">All</MenuItem>{d?.categories.map((c) => <MenuItem key={c.slug} value={c.slug}>{c.name}</MenuItem>)}</TextField><Button type="submit">Search</Button>
          </Stack>
          <Stack direction="row" sx={{ gap: 1, alignItems: 'center', flexWrap: 'wrap' }}><Typography>{d?.total} found</Typography>{picked.length > 0 ? <><Typography>{picked.length} selected</Typography><Button variant="contained" size="small" onClick={() => setBulk(true)}>Change selected</Button><Button size="small" onClick={() => setPicked([])}>Clear</Button></> : null}{d?.total > picked.length && <Button size="small" onClick={() => setPicked(d.ids.slice(0, 2000))}>Select all {d.total}</Button>}</Stack>
          <TableContainer><Table size="small"><TableHead><TableRow><TableCell padding="checkbox" /><TableCell>Product</TableCell><TableCell>Price</TableCell><TableCell>Status</TableCell><TableCell>To do</TableCell><TableCell /></TableRow></TableHead>
            <TableBody>{d?.products.map((p) => (
              <TableRow key={p.id} hover sx={{ verticalAlign: 'top' }}><TableCell padding="checkbox"><Checkbox checked={chosen.has(p.id)} onChange={() => setPicked(chosen.has(p.id) ? picked.filter((x) => x !== p.id) : [...picked, p.id])} slotProps={{ input: { 'aria-label': 'Select ' + p.name } }} /></TableCell>
                <TableCell><Stack direction="row" sx={{ gap: 1.5 }}>{p.image && <Box component="img" src={p.image.replace('/image/upload/', '/image/upload/c_limit,w_120,q_auto,f_auto/')} alt="" loading="lazy" sx={{ width: 44, height: 55, objectFit: 'cover' }} />}<Box>{p.name}<Typography variant="body2" color="text.secondary">{p.category}{p.featured ? ', on the home page' : ''}</Typography></Box></Stack></TableCell>
                <TableCell>{money(p.price)}</TableCell><TableCell><Chip size="small" label={d.labels[p.state]} color={COLOR[p.state]} /></TableCell><TableCell>{p.problems.join('. ')}</TableCell>
                <TableCell><Stack direction="row"><Button size="small" onClick={() => setEdit(p.id)}>Edit</Button>{p.listed && <Button size="small" component={Link} href={p.url} target="_blank">View</Button>}</Stack></TableCell></TableRow>))}</TableBody></Table></TableContainer>
          <Pager page={d?.page} pages={d?.pages} onPage={(page) => setFilter({ ...filter, page })} />
        </Loading></Stack></SurfaceCard>
      {edit && <EditProduct id={edit} canPublish={canPublish} onClose={() => setEdit('')} onSaved={() => done('Saved.')} />}
      {bulk && <BulkEdit ids={picked} defs={d.attributes} canPublish={canPublish} onClose={() => setBulk(false)} onDone={(n) => done(`${n} products changed. Use “Recent changes” to undo.`)} />}
      <Dialog open={Boolean(undo)} onClose={() => setUndo(null)} fullWidth maxWidth="sm"><DialogTitle>Recent changes</DialogTitle><DialogContent dividers>{undo?.length ? undo.map((b) => <Stack key={b.batch} direction="row" sx={{ justifyContent: 'space-between', gap: 2, py: 1 }}><Box>{b.count} {b.count === 1 ? 'product' : 'products'}: {b.changed.join(', ')}<Typography variant="body2" color="text.secondary">{b.by}, {when(b.at)}{b.undone ? ', undone' : ''}</Typography></Box>{!b.undone && <Button onClick={async () => { try { const { data } = await api.post(`${BASE}/batches/${b.batch}/undo`); setUndo(null); done(`${data.restored} products put back.`); } catch (e) { setUndo(null); setNote(errorText(e)); } }}>Undo</Button>}</Stack>) : 'No changes yet.'}</DialogContent><DialogActions><Button onClick={() => setUndo(null)}>Close</Button></DialogActions></Dialog>
    </PageContainer>
  );
}
