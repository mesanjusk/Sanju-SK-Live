import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import StudioEditor from './StudioEditor.jsx';
import { studioApi, messageOf } from './studioApi.js';
import { SIZE_PRESETS, UNITS, newDesign, round } from './studioModel.mjs';
import './studio.css';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const FILTERS = [['', 'All'], ['design', 'Designs'], ['template', 'Product templates']];

function NewDesignDialog({ onClose, onCreated }) {
  const [preset, setPreset] = useState(SIZE_PRESETS[1]);
  const [custom, setCustom] = useState({ unit: 'mm', width: 100, height: 150, bleed: 3 });
  const [title, setTitle] = useState('');
  const [pages, setPages] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const size = preset ?? { ...custom, width: Number(custom.width), height: Number(custom.height), bleed: Number(custom.bleed) };
  async function create(e) {
    e.preventDefault();
    setError('');
    if (!(size.width > 0 && size.height > 0 && size.bleed >= 0)) { setError('Enter a width, height and bleed.'); return; }
    if (size.bleed > Math.min(size.width, size.height) / 4) { setError('Bleed is too large for this size.'); return; }
    setBusy(true);
    try {
      const document = newDesign({ unit: size.unit, width: size.width, height: size.height, bleed: size.bleed, pages });
      const design = await studioApi.createDesign({ title: title.trim() || (preset?.label ?? 'Custom design'), document });
      onCreated(design.designUuid);
    } catch (err) {
      setError(messageOf(err, 'The design could not be created.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="sks-dialog-back" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="sks-dialog" role="dialog" aria-modal="true" aria-labelledby="sks-new-title" onSubmit={create}>
        <h2 id="sks-new-title">New design</h2>
        <label className="sks-label">Name
          <input className="sks-input" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Patil wedding card" autoFocus />
        </label>
        <h3 style={{ marginTop: 12 }}>Size</h3>
        <div className="sks-presets">
          {SIZE_PRESETS.map(p => (
            <button key={p.key} type="button" className="sks-preset" aria-pressed={preset?.key === p.key} onClick={() => setPreset(p)}>
              <strong>{p.label}</strong>
              <small>{p.width} × {p.height} {p.unit}{p.bleed ? ' · ' + p.bleed + ' ' + p.unit + ' bleed' : ''}</small>
            </button>
          ))}
          <button type="button" className="sks-preset" aria-pressed={!preset} onClick={() => setPreset(null)}><strong>Custom size</strong><small>Any size in mm, cm or in</small></button>
        </div>
        {!preset && (
          <div className="sks-grid2" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            <label className="sks-label">Unit
              <select className="sks-input" value={custom.unit} onChange={e => setCustom(c => ({ ...c, unit: e.target.value }))}>{Object.keys(UNITS).map(u => <option key={u} value={u}>{u}</option>)}</select>
            </label>
            {['width', 'height', 'bleed'].map(k => (
              <label key={k} className="sks-label">{k[0].toUpperCase() + k.slice(1)}
                <input className="sks-input" type="number" min={k === 'bleed' ? 0 : 1} step="any" value={custom[k]} onChange={e => setCustom(c => ({ ...c, [k]: e.target.value }))} required />
              </label>
            ))}
          </div>
        )}
        <label className="sks-label" style={{ marginTop: 10, maxWidth: 160 }}>Pages
          <input className="sks-input" type="number" min="1" max="48" value={pages} onChange={e => setPages(Math.min(48, Math.max(1, Math.round(Number(e.target.value) || 1))))} />
        </label>
        <p className="sks-note">Final trim size {round(size.width || 0, 3)} × {round(size.height || 0, 3)} {size.unit}. Bleed is extra artwork beyond the cut line; the safe margin is set automatically.</p>
        {error && <div className="sks-alert" role="alert">{error}</div>}
        <div className="sks-row" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
          <button type="button" className="sks-btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="sks-btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create design'}</button>
        </div>
      </form>
    </div>
  );
}

export default function DesignStudio() {
  const [params, setParams] = useSearchParams();
  const open = UUID.test(params.get('design') ?? '') ? params.get('design') : null;
  const [filter, setFilter] = useState('');
  const [state, setState] = useState({ items: [], next: null, busy: true, error: '' });
  const [creating, setCreating] = useState(false);
  const [reload, setReload] = useState(0);

  const setOpen = useCallback(uuid => {
    setParams(prev => {
      const next = new URLSearchParams(prev);
      if (uuid) next.set('design', uuid); else next.delete('design');
      return next;
    });
  }, [setParams]);

  useEffect(() => {
    if (open) return undefined;
    let live = true;
    setState(s => ({ ...s, busy: true, error: '' }));
    studioApi.listDesigns(filter ? { kind: filter } : {})
      .then(r => live && setState({ items: r.items, next: r.nextCursor, busy: false, error: '' }))
      .catch(err => live && setState({ items: [], next: null, busy: false, error: messageOf(err, 'Designs could not be loaded.') }));
    return () => { live = false; };
  }, [filter, open, reload]);

  async function more() {
    setState(s => ({ ...s, busy: true }));
    try {
      const r = await studioApi.listDesigns({ ...(filter ? { kind: filter } : {}), before: state.next });
      setState(s => ({ items: [...s.items, ...r.items], next: r.nextCursor, busy: false, error: '' }));
    } catch (err) {
      setState(s => ({ ...s, busy: false, error: messageOf(err, 'More designs could not be loaded.') }));
    }
  }

  if (open) {
    return <StudioEditor key={open} designUuid={open} onExit={() => { setOpen(null); setReload(n => n + 1); }} onOpen={setOpen} />;
  }
  return (
    <div className="sks sks-home">
      <div className="sks-home-head">
        <div>
          <h2>Designs &amp; templates</h2>
          <p className="sks-note">Print-ready designs and product templates with real sizes, bleed and safe areas.</p>
        </div>
        <button type="button" className="sks-btn primary" onClick={() => setCreating(true)}>+ New design</button>
      </div>
      <div className="sks-row" role="tablist" aria-label="Filter designs" style={{ marginBottom: 12 }}>
        {FILTERS.map(([key, label]) => <button key={key || 'all'} type="button" role="tab" className="sks-btn" aria-selected={filter === key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}
      </div>
      {state.error && <div className="sks-alert" role="alert">{state.error} <button type="button" className="sks-btn small" onClick={() => setReload(n => n + 1)}>Retry</button></div>}
      {state.busy && !state.items.length ? <p className="sks-note" role="status">Loading designs…</p> : (
        <div className="sks-cards">
          {state.items.map(d => (
            <button key={d.designUuid} type="button" className="sks-card" onClick={() => setOpen(d.designUuid)}>
              <strong title={d.title}>{d.title}</strong>
              <span className="sks-row">
                <span className={'sks-badge' + (d.kind === 'template' ? '' : ' grey')}>{d.kind === 'template' ? 'Template' : 'Design'}</span>
                {d.ownerKind && d.ownerKind !== 'staff' && <span className="sks-badge grey">Customer</span>}
                {d.lockedForOrder && <span className="sks-badge green">Ordered</span>}
              </span>
              <small className="sks-note">Revision {d.revision} · {new Date(d.updatedAt).toLocaleString()}</small>
            </button>
          ))}
          {!state.items.length && !state.error && <p className="sks-note">No designs yet. Start with “New design”.</p>}
        </div>
      )}
      {state.next && <button type="button" className="sks-btn" style={{ marginTop: 12 }} disabled={state.busy} onClick={more}>Load more</button>}
      {creating && <NewDesignDialog onClose={() => setCreating(false)} onCreated={uuid => { setCreating(false); setOpen(uuid); }} />}
    </div>
  );
}
