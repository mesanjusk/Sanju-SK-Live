import { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, CircularProgress, Dialog, DialogActions,
  DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography,
} from '@mui/material';
import { PageContainer, SurfaceCard } from '../../components/admin/AdminUiKit';
import { mediaMetadataPatch, mediaQuery, safeMediaUrls } from '../../components/admin/mediaWorkspace.mjs';
import api from '../../api';

const initial = { q: '', folder: '', tag: '', source: '', type: 'all' };
const uploadLimit = 10 * 1024 * 1024;

export default function MediaLibrary({ canEditMetadata }) {
  const [draft, setDraft] = useState(initial), [filters, setFilters] = useState(initial);
  const [page, setPage] = useState(1), [refresh, setRefresh] = useState(0);
  const [items, setItems] = useState([]), [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true), [uploading, setUploading] = useState(false);
  const [fetchError, setFetchError] = useState(''), [notice, setNotice] = useState(null);
  const [edit, setEdit] = useState(null), [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState(''), [stale, setStale] = useState(false);

  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    setLoading(true); setFetchError('');
    api.get('/api/assets', { params: mediaQuery(filters, page), signal: controller.signal, timeout: 12000 })
      .then(({ data }) => { if (current) { setItems(data.items ?? []); setMore(Boolean(data.hasMore)); } })
      .catch(() => { if (current) { setFetchError('The media library could not be loaded.'); setItems([]); setMore(false); } })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; controller.abort(); };
  }, [filters, page, refresh]);

  function search(event) { event.preventDefault(); setFilters({ ...draft }); setPage(1); }
  function reset() { setDraft(initial); setFilters(initial); setPage(1); }
  function startEdit(asset) {
    setEdit({ asset, name: asset.name ?? '', folder: asset.folder ?? '', tags: (asset.tags ?? []).join(', ') });
    setEditError(''); setStale(false);
  }
  async function saveEdit(event) {
    event.preventDefault();
    if (editing || stale || !edit.name.trim()) return;
    setEditing(true); setEditError('');
    try {
      await api.patch('/api/assets/' + encodeURIComponent(edit.asset._id) + '/metadata',
        mediaMetadataPatch(edit.asset, edit), { timeout: 12000 });
      setEdit(null); setRefresh(n => n + 1);
      setNotice({ severity: 'success', text: 'Saved asset details. The original was not changed.' });
    } catch (err) {
      if (err.response?.status === 409) {
        setStale(true); setRefresh(n => n + 1);
        setEditError('This asset changed while you were editing. Close and reopen it to review the latest details.');
      } else {
        setEditError(err.response?.data?.message || 'Asset details could not be saved.');
      }
    } finally { setEditing(false); }
  }
  async function addFile(event) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file || uploading) return;
    if (file.size > uploadLimit) {
      setNotice({ severity: 'error', text: 'Choose an image under 10 MB.' }); return;
    }
    setUploading(true); setNotice(null);
    try {
      const data = new FormData(); data.set('image', file);
      await api.post('/api/assets', data, { timeout: 120000 });
      reset(); setRefresh(n => n + 1);
      setNotice({ severity: 'success', text: 'The image is available in the shared library. Matching originals are reused.' });
    } catch (err) {
      setNotice({ severity: 'error', text: err.response?.data?.message || 'Upload was not confirmed. Refresh before retrying.' });
    } finally { setUploading(false); }
  }

  return <PageContainer title="Shared media library" breadcrumb={['Workspace', 'Catalogue']}>
    <SurfaceCard>
      <Stack gap={2}>
        <Typography color="text.secondary">Find reusable public images, registered videos, and shared music. Private customer artwork is not listed here. Image previews are smaller copies; opening an original leaves it unchanged.</Typography>
        <Box component="form" onSubmit={search} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(5, 1fr)' }, gap: 1.5 }}>
          {[['q','Search asset names',80],['folder','Folder',163],['tag','Tag',32],['source','Source',64]].map(([key, label, max]) =>
            <TextField key={key} size="small" label={label} value={draft[key]}
              onChange={e => setDraft({ ...draft, [key]: e.target.value })}
              inputProps={{ maxLength: max }} placeholder={key === 'folder' ? 'e.g. Wedding/Print or / for unfiled' : undefined} />)}
          <TextField select size="small" label="Media type" value={draft.type} onChange={e => setDraft({ ...draft, type: e.target.value })}>
            <MenuItem value="all">All media</MenuItem><MenuItem value="image">Images</MenuItem><MenuItem value="video">Videos</MenuItem><MenuItem value="audio">Audio</MenuItem>
          </TextField>
          <Stack direction="row" gap={1} sx={{ gridColumn: '1 / -1', flexWrap: 'wrap' }}>
            <Button type="submit" variant="contained">Search</Button><Button onClick={reset}>Clear filters</Button>
            <Button component="label" variant="outlined" disabled={uploading}>
              {uploading ? 'Uploading…' : 'Upload original image'}
              <input type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={addFile} disabled={uploading} />
            </Button>
          </Stack>
        </Box>
        {notice && <Alert severity={notice.severity} onClose={() => setNotice(null)}>{notice.text}</Alert>}
        {fetchError && <Alert severity="error" action={<Button onClick={() => setRefresh(n => n + 1)}>Retry</Button>}>{fetchError}</Alert>}
        {loading ? <Stack direction="row" gap={1} alignItems="center" role="status"><CircularProgress size={20} />Loading media…</Stack>
        : !items.length && !fetchError ? <Typography role="status">No matching registered media.</Typography> : <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))', lg: 'repeat(3,minmax(0,1fr))' } }}>
          {items.map(asset => {
            const type = asset.resourceType || 'image';
            const { original, preview } = safeMediaUrls(asset.originalUrl, type);
            return <Card variant="outlined" key={asset._id} component="article">
              <Box sx={{ height: 128, bgcolor: 'primary.light', display: 'grid', placeItems: 'center' }}>
                {preview ? <Box component="img" src={preview} alt="" loading="lazy" decoding="async" sx={{ maxWidth: '100%', maxHeight: 128, objectFit: 'contain' }} />
                  : <Typography color="text.secondary">{type === 'video' ? 'Video' : type === 'audio' ? 'Audio' : 'Preview unavailable'}</Typography>}
              </Box>
              <CardContent>
                <Typography component="h3" variant="subtitle1" sx={{ overflowWrap: 'anywhere' }}>{asset.name || 'Untitled asset'}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                  {[asset.folder || 'Unfiled', asset.source, asset.width && asset.height && asset.width + ' × ' + asset.height + ' px', asset.version && 'Original v' + asset.version].filter(Boolean).join(' · ')}
                </Typography>
                {(asset.tags?.length > 0) && <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{asset.tags.join(', ')}</Typography>}
                <Stack direction="row" gap={1} flexWrap="wrap">
                  {original && <Button href={original} target="_blank" rel="noopener noreferrer">Open original</Button>}
                  {canEditMetadata && <Button onClick={() => startEdit(asset)}>Edit details</Button>}
                </Stack>
              </CardContent>
            </Card>;
          })}
        </Box>}
        <Stack direction="row" gap={1} alignItems="center" aria-label="Media pagination">
          <Button disabled={loading || page === 1} onClick={() => setPage(n => n - 1)}>Previous</Button>
          <Typography variant="body2">Page {page}</Typography>
          <Button disabled={loading || !more} onClick={() => setPage(n => n + 1)}>Next</Button>
        </Stack>
      </Stack>
    </SurfaceCard>
    <Dialog open={Boolean(edit)} onClose={editing ? undefined : () => setEdit(null)} fullWidth maxWidth="sm" aria-labelledby="edit-media-title">
      {edit && <Box component="form" onSubmit={saveEdit}>
        <DialogTitle id="edit-media-title">Edit asset details</DialogTitle>
        <DialogContent><Stack gap={2} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">Moving folders does not move or replace the original file.</Typography>
          {editError && <Alert severity="error">{editError}</Alert>}
          <TextField required label="Name" value={edit.name} inputProps={{ maxLength: 180 }} onChange={e => setEdit({ ...edit, name: e.target.value })} />
          <TextField label="Folder" value={edit.folder} onChange={e => setEdit({ ...edit, folder: e.target.value })}
            inputProps={{ maxLength: 163 }} helperText="Use / between levels, or leave blank to unfile." />
          <TextField label="Tags" value={edit.tags} onChange={e => setEdit({ ...edit, tags: e.target.value })}
            inputProps={{ maxLength: 416 }} helperText="Comma-separated, up to 12 tags." />
        </Stack></DialogContent>
        <DialogActions><Button onClick={() => setEdit(null)} disabled={editing}>Close</Button>
          <Button type="submit" variant="contained" disabled={editing || stale || !edit.name.trim()}>{editing ? 'Saving…' : 'Save details'}</Button>
        </DialogActions>
      </Box>}
    </Dialog>
  </PageContainer>;
}
