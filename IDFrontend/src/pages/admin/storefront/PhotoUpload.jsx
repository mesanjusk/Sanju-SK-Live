import { useMemo, useState } from 'react';
import { Alert, Autocomplete, Box, Button, LinearProgress, Stack, TextField, Typography } from '@mui/material';
import api from '../../../api';
import { PageContainer, SurfaceCard } from '../../../components/admin/AdminUiKit';
import { BASE, Field, errorText, useLoad } from './kit';

const OK = /^image\/(jpeg|png|webp)$/, MAX = 10 * 1024 * 1024;

/**
 * Many photos at once. The card number in each file name says where it goes;
 * staff check the matches before anything is uploaded.
 */
export default function PhotoUpload({ onNavigate }) {
  const [rows, setRows] = useState([]), [busy, setBusy] = useState(0), [error, setError] = useState(''), [done, setDone] = useState(null), [prefix, setPrefix] = useState('');
  const all = useLoad(() => api.get(BASE + '/products', { params: { category: '' } }), 'all');
  const [found, setFound] = useState([]);
  const search = async (q) => { if (q.length < 2) return; try { setFound((await api.get(BASE + '/products', { params: { q } })).data.products); } catch { /* keep the last list */ } };
  const choose = async (files) => {
    setError(''); setDone(null);
    const list = [...files].slice(0, 200);
    try {
      const { data } = await api.post(BASE + '/photos/match', { names: list.map((f) => (prefix && /^\d/.test(f.name) ? prefix + '-' : '') + f.name) });
      setRows(list.map((file, i) => { const m = data.matches[i].match; return { file, key: file.name + file.size + i, url: URL.createObjectURL(file), product: m ? { id: m.productUuid, code: m.code } : null, role: m?.role || '', bad: !OK.test(file.type) ? 'Use a JPG, PNG or WebP photo.' : file.size > MAX ? 'Larger than 10 MB. Save a smaller copy.' : '' }; }));
    } catch (e) { setError(errorText(e, 'The files could not be read.')); }
  };
  const set = (key, change) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...change } : x)));
  const ready = rows.filter((r) => r.product && !r.bad && !r.assetUuid), left = rows.filter((r) => !r.product || r.bad);
  const upload = async () => {
    setError('');
    const photos = rows.filter((r) => r.assetUuid && !r.assigned).map((r) => ({ key: r.key, product: r.product.id, assetUuid: r.assetUuid, role: r.role }));
    for (let i = 0; i < ready.length; i += 1) {
      setBusy(i + 1);
      const r = ready[i], form = new FormData(); form.append('image', r.file);
      try { const { data } = await api.post('/api/assets', form, { timeout: 120000 }); set(r.key, { assetUuid: data.assetUuid }); photos.push({ key: r.key, product: r.product.id, assetUuid: data.assetUuid, role: r.role }); } catch (e) { set(r.key, { bad: errorText(e, 'Not uploaded. Try this photo again.') }); }
    }
    if (photos.length) try { const { data } = await api.post(BASE + '/photos/assign', { photos }); setDone(data.changed); setRows((all2) => all2.map((x) => (photos.some((p) => p.key === x.key) ? { ...x, assigned: true } : x)).filter((x) => !x.assigned)); } catch (e) { setError(errorText(e) + ' The photos are safe in the media library.'); }
    setBusy(0); all.reload();
  };
  const options = useMemo(() => found.map((p) => ({ id: p.id, code: p.code || p.name })), [found]);
  return (
    <PageContainer title="Add photos in bulk" breadcrumb={['Workspace', 'Shop front']} actions={<Button onClick={() => onNavigate('store-products')}>Back to catalogue</Button>}>
      <SurfaceCard sx={{ p: { xs: 2, md: 3 } }}><Stack sx={{ gap: 2 }}>
        <Typography>Name each photo with its card number: <b>M-508.jpg</b> for the front, <b>M-508-back.jpg</b>, <b>M-508-inside.jpg</b> or <b>M-508-envelope.jpg</b> for the others. Check the matches below, then upload.</Typography>
        {all.data && <Typography color="text.secondary">{all.data.noPhoto} of {all.data.all} products have no photo.</Typography>}
        <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1.5, alignItems: { sm: 'center' } }}><Field label="Brand, if files have only numbers" sx={{ maxWidth: 280 }} value={prefix} onChange={(v) => setPrefix(v.replace(/[^a-z]/gi, '').toUpperCase().slice(0, 4))} /><Button component="label" variant="contained" disabled={busy > 0}>Choose photos<input hidden type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => { choose(e.target.files); e.target.value = ''; }} /></Button></Stack>
        {error && <Alert severity="warning">{error}</Alert>}{done !== null && <Alert severity="success">Photos added to {done} products. They show on the website within a minute. You can undo this from “Recent changes” in the catalogue.</Alert>}
        {busy > 0 && <Box><LinearProgress variant="determinate" value={(busy / Math.max(1, ready.length)) * 100} /><Typography role="status">Uploading {busy} of {ready.length}. Keep this page open.</Typography></Box>}
        {rows.length > 0 && <><Typography>{ready.length} ready{left.length ? `, ${left.length} need a card number or another file` : ''}</Typography>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))' }}>{rows.map((r) => (
            <Stack key={r.key} sx={{ gap: 0.75, opacity: r.bad ? 0.75 : 1 }}><Box component="img" src={r.url} alt="" sx={{ width: '100%', aspectRatio: '3/4', objectFit: 'cover', bgcolor: 'grey.100' }} /><Typography variant="body2" noWrap title={r.file.name}>{r.file.name}</Typography>
              <Autocomplete size="small" options={options} value={r.product} getOptionLabel={(o) => o.code} isOptionEqualToValue={(a, b) => a.id === b.id} filterOptions={(x) => x} onInputChange={(_e, v, why) => why === 'input' && search(v)} onChange={(_e, product) => set(r.key, { product })} renderInput={(p) => <TextField {...p} label="Card" error={!r.product} />} />
              {r.bad && <Typography variant="body2" color="error">{r.bad}</Typography>}<Button size="small" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>Leave out</Button></Stack>))}</Box>
          <Box><Button variant="contained" size="large" disabled={busy > 0 || (!ready.length && !rows.some((r) => r.assetUuid))} onClick={upload}>Upload {ready.length} photos</Button></Box></>}
      </Stack></SurfaceCard></PageContainer>
  );
}
