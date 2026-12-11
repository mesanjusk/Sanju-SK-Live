import { useEffect, useState } from 'react';
import { FONTS } from './fonts.mjs';
import { CUSTOMER_FIELDS_BY_TYPE, pxToPt, ptToPx, round } from './studioModel.mjs';
import { layerLabel } from './studioController.js';
import { studioApi, messageOf } from './studioApi.js';

/** Number input that keeps a draft while typing and applies on blur/Enter. */
function NumberField({ label, value, onCommit, step = 0.1, min, max, suffix, disabled }) {
  const shown = value === undefined || value === null || Number.isNaN(value) ? '' : String(round(value, 3));
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  function apply() {
    const n = Number(draft);
    if (draft === '' || !Number.isFinite(n)) { setDraft(shown); return; }
    const clamped = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
    if (clamped !== value) onCommit(clamped);
    setDraft(String(round(clamped, 3)));
  }
  return (
    <label className="sks-label">{label}{suffix ? ' (' + suffix + ')' : ''}
      <input className="sks-input" type="number" step={step} min={min} max={max} value={draft} disabled={disabled}
        onChange={e => setDraft(e.target.value)} onBlur={apply} onKeyDown={e => { if (e.key === 'Enter') { apply(); e.currentTarget.blur(); } }} />
    </label>
  );
}

function ColorField({ label, value, onChange }) {
  const hex = typeof value === 'string' && /^#[0-9a-f]{6}/i.test(value) ? value.slice(0, 7) : '#000000';
  return (
    <label className="sks-label">{label}
      <span className="sks-row" style={{ flexWrap: 'nowrap' }}>
        <input type="color" value={hex} onChange={e => onChange(e.target.value)} aria-label={label} style={{ width: 38, height: 30, padding: 0, border: 0 }} />
        <input className="sks-input" value={hex} maxLength={7} aria-label={label + ' hex'} onChange={e => { if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toLowerCase()); }} />
      </span>
    </label>
  );
}

const ALIGN = [['left', 'Left'], ['center', 'Centre'], ['right', 'Right'], ['justify', 'Justify']];
const PAGE_ALIGN = [['left', '⇤', 'Align left'], ['center', '↔', 'Align centre'], ['right', '⇥', 'Align right'], ['top', '⤒', 'Align top'], ['middle', '↕', 'Align middle'], ['bottom', '⤓', 'Align bottom']];

export default function StudioInspector({ ctrl, head, savedAt, notify, onRestored }) {
  const [tab, setTab] = useState('edit');
  return (
    <div>
      <div className="sks-tabs" role="tablist">
        {[['edit', 'Edit'], ['layers', 'Layers'], ['history', 'History']].map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      {tab === 'edit' && <EditTab ctrl={ctrl} head={head} />}
      {tab === 'layers' && <LayersTab ctrl={ctrl} />}
      {tab === 'history' && <HistoryTab ctrl={ctrl} head={head} savedAt={savedAt} notify={notify} onRestored={onRestored} />}
    </div>
  );
}

// ---- edit ---------------------------------------------------------------------

function EditTab({ ctrl, head }) {
  const selected = ctrl.selected();
  const obj = selected.length === 1 ? selected[0] : null;
  const doc = ctrl.doc;
  if (!selected.length) {
    return (
      <div>
        <h3>Page</h3>
        <p className="sks-note">{doc.width} × {doc.height} {doc.unit} · bleed {doc.bleed} {doc.unit} · safe margin {doc.safeMargin} {doc.unit} · target {doc.dpi} DPI</p>
        <p className="sks-note"><span style={{ color: '#6d4bd8' }}>■</span> trim (cut line) · <span style={{ color: '#f04438' }}>■</span> bleed edge · <span style={{ color: '#12b76a' }}>■</span> safe area. Keep text inside the safe area; extend backgrounds to the bleed edge.</p>
        <h3>Shortcuts</h3>
        <p className="sks-note">Ctrl+Z undo · Ctrl+Shift+Z redo · Ctrl+D duplicate · Ctrl+G group · Delete remove · arrows nudge (Shift ×10) · Ctrl+wheel zoom · Alt while dragging disables snapping · Ctrl+S save.</p>
      </div>
    );
  }
  if (!obj) {
    return (
      <div>
        <h3>{selected.length} layers selected</h3>
        <Arrange ctrl={ctrl} />
        <div className="sks-row" style={{ marginTop: 8 }}>
          <button type="button" className="sks-btn" onClick={() => ctrl.group()}>Group</button>
          <button type="button" className="sks-btn" onClick={() => ctrl.duplicateSelection()}>Duplicate</button>
          <button type="button" className="sks-btn danger" onClick={() => ctrl.deleteSelection()}>Delete</button>
        </div>
      </div>
    );
  }
  const type = obj.sk.type;
  const box = ctrl.boxOf(obj);
  const locked = Boolean(obj.sk.locked);
  return (
    <div key={obj.sk.id}>
      <label className="sks-label">Layer name
        <input className="sks-input" defaultValue={obj.sk.name ?? ''} placeholder={layerLabel(obj)} maxLength={80} onChange={e => ctrl.setName(obj, e.target.value)} />
      </label>
      <div className="sks-row" style={{ marginTop: 8 }}>
        <button type="button" className="sks-btn small" onClick={() => ctrl.toggleLock(obj)} aria-pressed={locked}>{locked ? 'Unlock' : 'Lock'}</button>
        <button type="button" className="sks-btn small" onClick={() => ctrl.duplicateSelection()}>Duplicate</button>
        <button type="button" className="sks-btn small danger" disabled={locked} onClick={() => ctrl.deleteSelection()}>Delete</button>
        {type === 'group' && <button type="button" className="sks-btn small" onClick={() => ctrl.ungroup()}>Ungroup</button>}
      </div>
      <div className="sks-row" style={{ marginTop: 6 }}>
        <button type="button" className="sks-btn small" onClick={() => ctrl.moveLayer(obj, 'top')}>To front</button>
        <button type="button" className="sks-btn small" onClick={() => ctrl.moveLayer(obj, 'up')}>Forward</button>
        <button type="button" className="sks-btn small" onClick={() => ctrl.moveLayer(obj, 'down')}>Backward</button>
        <button type="button" className="sks-btn small" onClick={() => ctrl.moveLayer(obj, 'bottom')}>To back</button>
      </div>
      <Arrange ctrl={ctrl} />
      <h3>Position &amp; size</h3>
      <div className="sks-grid2">
        <NumberField label="X" suffix={doc.unit} value={box.x} disabled={locked} onCommit={v => ctrl.setBox(obj, { x: v })} />
        <NumberField label="Y" suffix={doc.unit} value={box.y} disabled={locked} onCommit={v => ctrl.setBox(obj, { y: v })} />
        <NumberField label="Width" suffix={doc.unit} value={box.w} min={0.01} disabled={locked} onCommit={v => ctrl.setBox(obj, { w: v })} />
        {type !== 'text' && obj.sk.shape !== 'line'
          ? <NumberField label="Height" suffix={doc.unit} value={box.h} min={0.01} disabled={locked} onCommit={v => ctrl.setBox(obj, { h: v })} />
          : <NumberField label="Height" suffix={doc.unit} value={box.h} disabled onCommit={() => {}} />}
        <NumberField label="Rotation" suffix="°" step={1} min={-360} max={360} value={box.rotation} disabled={locked} onCommit={v => ctrl.setBox(obj, { rotation: v })} />
        <label className="sks-label">Opacity {Math.round((obj.opacity ?? 1) * 100)}%
          <input type="range" min="0" max="1" step="0.01" value={obj.opacity ?? 1} onChange={e => ctrl.setProps(obj, { opacity: Number(e.target.value) })} />
        </label>
      </div>
      <div className="sks-row" style={{ marginTop: 6 }}>
        <button type="button" className="sks-btn small" aria-pressed={Boolean(obj.flipX)} onClick={() => ctrl.setProps(obj, { flipX: !obj.flipX })}>Flip ↔</button>
        <button type="button" className="sks-btn small" aria-pressed={Boolean(obj.flipY)} onClick={() => ctrl.setProps(obj, { flipY: !obj.flipY })}>Flip ↕</button>
      </div>
      {type === 'text' && <TextProps ctrl={ctrl} obj={obj} />}
      {type === 'shape' && <ShapeProps ctrl={ctrl} obj={obj} />}
      {type === 'image' && <ImageProps ctrl={ctrl} obj={obj} />}
      {CUSTOMER_FIELDS_BY_TYPE[type] && <CustomerProps ctrl={ctrl} obj={obj} isTemplate={head?.kind === 'template'} />}
    </div>
  );
}

function Arrange({ ctrl }) {
  return (
    <>
      <h3>Align {ctrl.selected().length > 1 ? 'to selection' : 'to page'}</h3>
      <div className="sks-row">
        {PAGE_ALIGN.map(([key, icon, label]) => <button key={key} type="button" className="sks-btn icon small" title={label} aria-label={label} onClick={() => ctrl.align(key)}>{icon}</button>)}
      </div>
    </>
  );
}

function TextProps({ ctrl, obj }) {
  const latin = FONTS.filter(f => f.script === 'latin'), deva = FONTS.filter(f => f.script === 'devanagari');
  return (
    <div>
      <h3>Text</h3>
      <label className="sks-label">Wording
        <textarea className="sks-input" rows={3} value={obj.text} onChange={e => ctrl.setProps(obj, { text: e.target.value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '') })} lang="mr" />
      </label>
      <label className="sks-label" style={{ marginTop: 6 }}>Font
        <select className="sks-input" value={obj.fontFamily} onChange={e => ctrl.setFont(obj, e.target.value)} style={{ fontFamily: obj.fontFamily }}>
          <optgroup label="English">{latin.map(f => <option key={f.family} value={f.family}>{f.family}</option>)}</optgroup>
          <optgroup label="Hindi / Marathi (Devanagari)">{deva.map(f => <option key={f.family} value={f.family}>{f.family}</option>)}</optgroup>
        </select>
      </label>
      <div className="sks-grid2" style={{ marginTop: 6 }}>
        <NumberField label="Size" suffix="pt" step={0.5} min={1} max={1500} value={pxToPt(obj.fontSize)} onCommit={v => ctrl.setProps(obj, { fontSize: ptToPx(v) })} />
        <ColorField label="Colour" value={obj.fill} onChange={v => ctrl.setProps(obj, { fill: v })} />
        <NumberField label="Line height" step={0.05} min={0.5} max={4} value={obj.lineHeight} onCommit={v => ctrl.setProps(obj, { lineHeight: v })} />
        <NumberField label="Letter spacing" step={10} min={-500} max={2000} value={obj.charSpacing} onCommit={v => ctrl.setProps(obj, { charSpacing: v })} />
      </div>
      <div className="sks-row" style={{ marginTop: 6 }}>
        <button type="button" className="sks-btn small" style={{ fontWeight: 700 }} aria-pressed={obj.fontWeight === 'bold'} onClick={() => ctrl.setProps(obj, { fontWeight: obj.fontWeight === 'bold' ? 'normal' : 'bold' })}>B</button>
        <button type="button" className="sks-btn small" style={{ fontStyle: 'italic' }} aria-pressed={obj.fontStyle === 'italic'} onClick={() => ctrl.setProps(obj, { fontStyle: obj.fontStyle === 'italic' ? 'normal' : 'italic' })}>I</button>
        <button type="button" className="sks-btn small" style={{ textDecoration: 'underline' }} aria-pressed={Boolean(obj.underline)} onClick={() => ctrl.setProps(obj, { underline: !obj.underline })}>U</button>
        {ALIGN.map(([key, label]) => <button key={key} type="button" className="sks-btn small" aria-pressed={obj.textAlign === key} onClick={() => ctrl.setProps(obj, { textAlign: key })}>{label}</button>)}
      </div>
      <div className="sks-grid2" style={{ marginTop: 6 }}>
        <ColorField label="Outline colour" value={obj.stroke || '#ffffff'} onChange={v => ctrl.setProps(obj, { stroke: v, paintFirst: 'stroke', strokeWidth: obj.strokeWidth || 1 })} />
        <NumberField label="Outline" suffix="px" step={0.5} min={0} max={50} value={obj.stroke ? obj.strokeWidth : 0} onCommit={v => ctrl.setProps(obj, v > 0 ? { strokeWidth: v, stroke: obj.stroke || '#ffffff', paintFirst: 'stroke' } : { strokeWidth: 0, stroke: null })} />
      </div>
    </div>
  );
}

function ShapeProps({ ctrl, obj }) {
  const line = obj.sk.shape === 'line';
  return (
    <div>
      <h3>{line ? 'Line' : 'Shape'}</h3>
      <div className="sks-grid2">
        {line
          ? <ColorField label="Colour" value={obj.stroke} onChange={v => ctrl.setProps(obj, { stroke: v, fill: v })} />
          : <ColorField label="Fill" value={obj.fill} onChange={v => ctrl.setProps(obj, { fill: v })} />}
        {line
          ? <NumberField label="Thickness" suffix="px" step={0.5} min={0.5} max={200} value={obj.strokeWidth} onCommit={v => ctrl.setProps(obj, { strokeWidth: v })} />
          : <>
            <ColorField label="Border colour" value={typeof obj.stroke === 'string' && obj.stroke.length === 7 ? obj.stroke : '#2d1b4e'} onChange={v => ctrl.setProps(obj, { stroke: v, strokeWidth: obj.strokeWidth || 2 })} />
            <NumberField label="Border" suffix="px" step={0.5} min={0} max={200} value={obj.strokeWidth} onCommit={v => ctrl.setProps(obj, { strokeWidth: v, ...(v > 0 && (!obj.stroke || obj.stroke === '#00000000') ? { stroke: '#2d1b4e' } : {}) })} />
          </>}
        {obj.sk.shape === 'rect' && <NumberField label="Corner radius" suffix="px" step={1} min={0} max={2000} value={obj.rx} onCommit={v => ctrl.setProps(obj, { rx: v, ry: v })} />}
      </div>
    </div>
  );
}

function ImageProps({ ctrl, obj }) {
  const report = ctrl.resolution().find(r => r.id === obj.sk.id);
  if (obj.sk.placeholder) {
    return <div className="sks-alert warn">This image is not available (deleted or private). The layer is kept so the layout does not change; replace or delete it before printing.</div>;
  }
  return (
    <div>
      <h3>Image</h3>
      {report && (
        <p className="sks-note">Prints at <strong>{report.effectiveDpi} DPI</strong> at this size.{' '}
          {report.effectiveDpi < 150 ? <span style={{ color: '#b42318' }}>Too low for sharp print – make it smaller or use a larger original.</span> : report.effectiveDpi < 300 ? 'Acceptable; 300 DPI is ideal.' : 'Good for print.'}
        </p>
      )}
      <p className="sks-note">Original: {obj.sk.sourceWidth ? obj.sk.sourceWidth + ' px wide' : 'unknown size'}.</p>
    </div>
  );
}

// ---- customer permissions -------------------------------------------------------------

function CustomerProps({ ctrl, obj, isTemplate }) {
  const policy = obj.sk.customer;
  const fields = CUSTOMER_FIELDS_BY_TYPE[obj.sk.type];
  const on = Boolean(policy?.editable);
  const update = patch => ctrl.setCustomer(obj, { ...policy, editable: true, ...patch });
  const toggleField = (field, checked) => {
    const next = new Set(policy?.fields ?? []);
    if (checked) next.add(field); else next.delete(field);
    const extra = {};
    if (field === 'fontFamily' && checked && !policy?.fonts) extra.fonts = [obj.fontFamily];
    if (field === 'fill' && checked && !policy?.colors) extra.colors = [typeof obj.fill === 'string' ? obj.fill.slice(0, 7) : '#000000'];
    if (field === 'fontSize' && checked && !policy?.fontSize) { const pt = pxToPt(obj.fontSize); extra.fontSize = { min: round(pt * 0.7, 1), max: round(pt * 1.3, 1) }; }
    update({ fields: [...next], ...extra });
  };
  return (
    <div>
      <h3>Customer permissions</h3>
      {!isTemplate && <p className="sks-note">Used when this design becomes a product template.</p>}
      <label className="sks-check"><input type="checkbox" checked={on} onChange={e => ctrl.enableCustomer(obj, e.target.checked)} /> Customers can personalise this layer</label>
      {on && (
        <div>
          <label className="sks-label">Field label shown to customers
            <input className="sks-input" defaultValue={policy.label ?? ''} maxLength={80} onChange={e => ctrl.setCustomer(obj, { ...obj.sk.customer, label: e.target.value }, { raw: true })} placeholder="e.g. Bride's name" />
          </label>
          <p className="sks-note" style={{ marginTop: 6 }}>Customers may change:</p>
          {fields.map(([field, label]) => (
            <label key={field} className="sks-check"><input type="checkbox" checked={policy.fields.includes(field)} onChange={e => toggleField(field, e.target.checked)} /> {label}</label>
          ))}
          <label className="sks-check"><input type="checkbox" checked={Boolean(policy.required)} onChange={e => update({ required: e.target.checked })} /> Required before ordering</label>
          {policy.fields.includes('text') && (
            <NumberField label="Maximum characters" step={1} min={1} max={5000} value={policy.maxLength ?? 200} onCommit={v => update({ maxLength: Math.round(v) })} />
          )}
          {policy.fields.includes('fontSize') && (
            <div className="sks-grid2">
              <NumberField label="Smallest size" suffix="pt" step={0.5} min={1} value={policy.fontSize?.min} onCommit={v => update({ fontSize: { min: v, max: Math.max(v, policy.fontSize?.max ?? v) } })} />
              <NumberField label="Largest size" suffix="pt" step={0.5} min={1} value={policy.fontSize?.max} onCommit={v => update({ fontSize: { min: Math.min(v, policy.fontSize?.min ?? v), max: v } })} />
            </div>
          )}
          {policy.fields.includes('fontFamily') && (
            <fieldset style={{ border: '1px solid #e4def2', borderRadius: 8, padding: 6, marginTop: 6, maxHeight: 160, overflowY: 'auto' }}>
              <legend className="sks-note">Fonts customers can choose</legend>
              {FONTS.map(f => (
                <label key={f.family} className="sks-check"><input type="checkbox" checked={(policy.fonts ?? []).includes(f.family)} onChange={e => {
                  const set = new Set(policy.fonts ?? []);
                  if (e.target.checked) set.add(f.family); else set.delete(f.family);
                  update({ fonts: [...set] });
                }} /> {f.family}</label>
              ))}
            </fieldset>
          )}
          {policy.fields.includes('fill') && (
            <label className="sks-label" style={{ marginTop: 6 }}>Colours customers can choose (hex, comma separated)
              <input className="sks-input" defaultValue={(policy.colors ?? []).join(', ')} onBlur={e => {
                const colors = e.target.value.split(/[\s,]+/).map(c => c.trim().toLowerCase()).filter(c => /^#[0-9a-f]{6}$/.test(c));
                update({ colors });
              }} />
            </label>
          )}
        </div>
      )}
    </div>
  );
}

// ---- layers -------------------------------------------------------------------------------

function LayersTab({ ctrl }) {
  const layers = ctrl.layers().slice().reverse();
  const selected = new Set(ctrl.selected());
  if (!layers.length) return <p className="sks-note">This page has no layers yet. Add text, images or shapes from the left.</p>;
  return (
    <ul className="sks-list" aria-label="Layers, top first">
      {layers.map(obj => (
        <li key={obj.sk.id} className={selected.has(obj) ? 'active' : ''}>
          <button type="button" className="grow" onClick={() => ctrl.select(obj)} style={{ opacity: obj.visible ? 1 : 0.5 }}>
            <small className="sks-note">{obj.sk.type}{obj.sk.customer ? ' · customer' : ''}</small> {layerLabel(obj)}
          </button>
          <button type="button" className="sks-btn small" aria-label={(obj.visible ? 'Hide ' : 'Show ') + layerLabel(obj)} onClick={() => ctrl.toggleVisible(obj)}>{obj.visible ? '👁' : '—'}</button>
          <button type="button" className="sks-btn small" aria-label={(obj.sk.locked ? 'Unlock ' : 'Lock ') + layerLabel(obj)} aria-pressed={Boolean(obj.sk.locked)} onClick={() => ctrl.toggleLock(obj)}>{obj.sk.locked ? '🔒' : '🔓'}</button>
          <button type="button" className="sks-btn small" aria-label="Move up" onClick={() => ctrl.moveLayer(obj, 'up')}>↑</button>
          <button type="button" className="sks-btn small" aria-label="Move down" onClick={() => ctrl.moveLayer(obj, 'down')}>↓</button>
        </li>
      ))}
    </ul>
  );
}

// ---- revision history ----------------------------------------------------------------------------

const SOURCE = { editor: 'Saved', autosave: 'Autosave', restore: 'Restored', customer: 'Customer edit', personalize: 'Personalised' };

function HistoryTab({ ctrl, head, savedAt, notify, onRestored }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    studioApi.revisions(head.designUuid).then(r => live && setRows(r.revisions)).catch(err => live && setError(messageOf(err, 'History could not be loaded.')));
    return () => { live = false; };
  }, [head.designUuid, savedAt]);
  async function restore(row) {
    if (!window.confirm('Restore revision ' + row.revision + '? Your current version stays in the history.')) return;
    setBusy(true);
    try {
      await studioApi.restore(head.designUuid, row.revisionUuid, head.revision);
      notify('Restored revision ' + row.revision + ' as a new revision.', 'ok');
      onRestored();
    } catch (err) {
      notify(messageOf(err, 'Restore failed.'), 'error');
    } finally {
      setBusy(false);
    }
  }
  if (error) return <div className="sks-alert" role="alert">{error}</div>;
  if (!rows) return <p className="sks-note" role="status">Loading history…</p>;
  return (
    <div>
      <p className="sks-note">Every save is kept. Restoring adds a new revision; nothing is overwritten.</p>
      <ul className="sks-list">
        {rows.map(row => (
          <li key={row.revisionUuid} className={row.revisionUuid === head.revisionUuid ? 'active' : ''}>
            <span className="grow">
              <strong>r{row.revision}</strong> · {SOURCE[row.source] ?? row.source}<br />
              <small className="sks-note">{new Date(row.createdAt).toLocaleString()}{row.note ? ' · ' + row.note : ''}</small>
            </span>
            {row.revisionUuid !== head.revisionUuid && <button type="button" className="sks-btn small" disabled={busy || ctrl.loading} onClick={() => restore(row)}>Restore</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
