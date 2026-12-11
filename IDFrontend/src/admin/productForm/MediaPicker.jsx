import { useEffect, useId, useRef, useState } from 'react';
import api from '../../api';

const thumb = url => (url && url.includes('/upload/') ? url.replace('/upload/', '/upload/c_limit,w_240,h_240,f_auto,q_auto/') : url);
const videoThumb = url => (url ? url.replace('/video/upload/', '/video/upload/so_0,c_limit,w_240,h_240/').replace(/\.[a-z0-9]+$/i, '.jpg') : url);

/** Pick one or more items from the central media library (and upload images to it). */
export default function MediaPicker({ type = 'image', title, onPick, onClose, exclude = [] }) {
  const heading = useId();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState([]);
  const [reload, setReload] = useState(0);
  const dialog = useRef(null);
  const skip = new Set(exclude);

  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      setBusy(true);
      setError('');
      api.get('/api/assets', { params: { type, q: q.trim() || undefined, page } })
        .then(r => { if (live) { setItems(r.data.items || []); setMore(Boolean(r.data.hasMore)); } })
        .catch(e => { if (live) { setItems([]); setMore(false); setError(e.response?.data?.message || 'The media library could not be loaded.'); } })
        .finally(() => live && setBusy(false));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [type, q, page, reload]);

  useEffect(() => {
    dialog.current?.focus();
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function upload(e) {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    setError('');
    const added = [];
    try {
      for (const file of files.slice(0, 10)) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error(file.name + ': use JPG, PNG or WebP.');
        if (file.size > 10 * 1024 * 1024) throw new Error(file.name + ' is larger than 10 MB.');
        const form = new FormData();
        form.append('image', file);
        const r = await api.post('/api/assets', form, { timeout: 120000 });
        added.push(r.data);
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Upload failed.');
    } finally {
      setBusy(false);
      if (added.length) {
        setChosen(c => [...c, ...added.filter(a => !c.some(x => x.assetUuid === a.assetUuid))]);
        setPage(1);
        setReload(n => n + 1);
      }
    }
  }

  const toggle = asset => setChosen(c => (c.some(x => x.assetUuid === asset.assetUuid) ? c.filter(x => x.assetUuid !== asset.assetUuid) : [...c, asset]));

  return (
    <div className="fixed inset-0 z-[1400] flex items-start justify-center overflow-y-auto bg-black/50 p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={heading} className="w-full max-w-4xl rounded-2xl bg-white p-5 shadow-2xl outline-none">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 id={heading} className="text-lg font-bold text-gray-900">{title}</h3>
          <button type="button" onClick={onClose} className="rounded-full bg-gray-100 px-3 py-1 text-sm" aria-label="Close media library">✕</button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" aria-label="Search the media library" placeholder="Search by name" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} className="min-w-[200px] flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm" />
          {type === 'image' && (
            <label className="cursor-pointer rounded-lg border border-violet-300 bg-violet-50 px-3 py-2 text-sm font-semibold text-violet-900">
              Upload images
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={busy} onChange={upload} />
            </label>
          )}
        </div>
        {type === 'image' && <p className="mt-1 text-xs text-gray-500">Upload originals (JPG, PNG or WebP, up to 10 MB). Uploads go to the shared media library so they can be reused.</p>}
        {type === 'video' && <p className="mt-1 text-xs text-gray-500">Videos are added to the media library from the Videos section.</p>}
        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        <div className="mt-3 grid max-h-[55vh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-4 md:grid-cols-5" aria-busy={busy}>
          {items.map(asset => {
            const picked = chosen.some(x => x.assetUuid === asset.assetUuid);
            const used = skip.has(asset.assetUuid);
            return (
              <button type="button" key={asset._id} disabled={used || !asset.assetUuid} aria-pressed={picked} onClick={() => toggle(asset)}
                className={'relative overflow-hidden rounded-xl border p-1 text-left disabled:opacity-40 ' + (picked ? 'border-violet-600 ring-2 ring-violet-500' : 'border-gray-200')}>
                <img loading="lazy" src={type === 'video' ? videoThumb(asset.originalUrl) : thumb(asset.originalUrl)} alt="" className="h-28 w-full rounded-lg bg-gray-50 object-contain" />
                <span className="mt-1 block truncate text-xs font-medium">{asset.name || 'Untitled'}</span>
                <span className="block text-[11px] text-gray-500">{asset.width && asset.height ? asset.width + ' × ' + asset.height : ''}{used ? ' · already added' : ''}</span>
                {picked && <span className="absolute right-2 top-2 rounded-full bg-violet-600 px-2 text-xs font-bold text-white">✓</span>}
              </button>
            );
          })}
          {!busy && !items.length && !error && <p className="col-span-full py-6 text-center text-sm text-gray-500">Nothing found.</p>}
          {busy && <p role="status" className="col-span-full py-6 text-center text-sm text-gray-500">Loading…</p>}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <button type="button" className="rounded-lg border px-3 py-1.5 text-sm disabled:opacity-40" disabled={page === 1 || busy} onClick={() => setPage(p => p - 1)}>Previous</button>
            <button type="button" className="rounded-lg border px-3 py-1.5 text-sm disabled:opacity-40" disabled={!more || busy} onClick={() => setPage(p => p + 1)}>Next</button>
          </div>
          <div className="flex gap-2">
            <button type="button" className="rounded-lg border px-4 py-2 text-sm" onClick={onClose}>Cancel</button>
            <button type="button" className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40" disabled={!chosen.length} onClick={() => onPick(chosen)}>
              Add {chosen.length || ''} {chosen.length === 1 ? 'item' : 'items'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
