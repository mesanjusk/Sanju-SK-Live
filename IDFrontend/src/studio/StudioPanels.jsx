import { useEffect, useMemo, useRef, useState } from 'react';
import api from '../api';
import { safeMediaUrls } from '../components/admin/mediaWorkspace.mjs';
import { studioApi, messageOf } from './studioApi.js';
import { round } from './studioModel.mjs';

export const PANELS = [
  { key: 'ai', label: 'AI Design', icon: '✦' },
  { key: 'templates', label: 'Template', icon: '▦' },
  { key: 'text', label: 'Text', icon: 'T' },
  { key: 'images', label: 'Images', icon: '▣' },
  { key: 'elements', label: 'Elements', icon: '◆' },
  { key: 'uploads', label: 'Uploads', icon: '⇪' },
  { key: 'backgrounds', label: 'Background', icon: '▧' },
  { key: 'pages', label: 'Pages', icon: '❐' },
  { key: 'print', label: 'Print sheet', icon: '⎙' },
];

const SWATCHES = ['#ffffff', '#fdf6e3', '#fff1f2', '#fef3c7', '#ecfdf5', '#eff6ff', '#f5f3ff', '#f3e8ff',
  '#111827', '#2d1b4e', '#7f1d1d', '#9a3412', '#a16207', '#166534', '#1e3a8a', '#6d4bd8',
  '#c2410c', '#be123c', '#db2777', '#d4af37', '#b8860b', '#0f766e', '#0369a1', '#4c1d95'];

const ACCEPT = 'image/jpeg,image/png,image/webp';
const MAX_UPLOAD = 10 * 1024 * 1024;

export default function StudioPanels(props) {
  const { panel } = props;
  return (
    <div>
      {panel === 'ai' && <AiPanel {...props} />}
      {panel === 'templates' && <TemplatePanel {...props} />}
      {panel === 'text' && <TextPanel {...props} />}
      {panel === 'images' && <MediaPanel {...props} onPick={asset => props.ctrl.addImage(asset)} title="Media library" />}
      {panel === 'elements' && <ElementsPanel {...props} />}
      {panel === 'uploads' && <UploadPanel {...props} />}
      {panel === 'backgrounds' && <BackgroundPanel {...props} />}
      {panel === 'pages' && <PagesPanel {...props} />}
      {panel === 'print' && <PrintPanel {...props} />}
    </div>
  );
}

function useUpload(ctrl, notify) {
  const [busy, setBusy] = useState(false);
  async function upload(file, place = asset => ctrl.addImage(asset)) {
    if (!file) return;
    if (!ACCEPT.split(',').includes(file.type)) { notify('Upload a JPG, PNG or WebP image.', 'error'); return; }
    if (file.size > MAX_UPLOAD) { notify('Images must be 10 MB or smaller.', 'error'); return; }
    setBusy(true);
    try {
      const asset = await studioApi.uploadAsset(file);
      await place(asset);
      notify('Added "' + (asset.name || file.name) + '" (' + asset.width + ' × ' + asset.height + ' px) to the media library and the page.', 'ok');
    } catch (err) {
      notify(err?.response ? messageOf(err, 'Upload failed.') : (err?.message || 'Upload failed.'), 'error');
    } finally {
      setBusy(false);
    }
  }
  return { busy, upload };
}

function UploadButton({ busy, onFile, label = 'Upload image' }) {
  const ref = useRef(null);
  return (
    <>
      <button type="button" className="sks-btn primary" style={{ width: '100%', justifyContent: 'center' }} disabled={busy} onClick={() => ref.current?.click()}>{busy ? 'Uploading…' : label}</button>
      <input ref={ref} type="file" accept={ACCEPT} hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; onFile(f); }} />
    </>
  );
}

// ---- AI ---------------------------------------------------------------------

function AiPanel({ ctrl, notify }) {
  const { busy, upload } = useUpload(ctrl, notify);
  return (
    <div>
      <h3>AI design</h3>
      <div className="sks-alert info">
        AI generation is switched off. It is a paid feature and stays disabled until the owner sets up a provider and a monthly budget in Settings. Nothing is sent to any AI service from here.
      </div>
      <h3>Import from ChatGPT</h3>
      <p className="sks-note">Made artwork in ChatGPT or another tool? Download the image there, then upload it here. It is saved to the media library and placed on this page as a normal image layer.</p>
      <UploadButton busy={busy} onFile={f => upload(f)} label="Upload AI artwork" />
      <p className="sks-note">Check the print resolution in the right panel after placing it. AI images are often 1024–2048 px, which prints sharp only at small sizes; raising the DPI setting does not add detail.</p>
    </div>
  );
}

// ---- templates ------------------------------------------------------------------

function countCustomerLayers(doc) {
  let n = 0;
  const walk = layers => layers.forEach(l => { if (l.customer?.editable) n += 1; if (l.children) walk(l.children); });
  doc.pages.forEach(p => walk(p.layers));
  return n;
}

function TemplatePanel({ ctrl, head, template, setTemplate, notify, save, onOpen }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [product, setProduct] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (head?.kind === 'template' || query.trim().length < 2) { setResults([]); return undefined; }
    let live = true;
    const t = setTimeout(() => {
      studioApi.searchProducts(query.trim()).then(r => { if (live) setResults((r.items || []).filter(p => p.productUuid)); }).catch(() => live && setResults([]));
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [query, head?.kind]);

  if (head?.kind === 'template') {
    const editable = countCustomerLayers(ctrl.doc);
    const published = template?.publishedRevisionUuid;
    const upToDate = published && published === head.revisionUuid;
    async function publish() {
      setBusy(true);
      try {
        const revisionUuid = await save();
        if (!revisionUuid) return;
        const result = await studioApi.publishTemplate(template.templateUuid, revisionUuid);
        setTemplate(t => ({ ...t, status: 'published', publishedRevisionUuid: result.publishedRevisionUuid }));
        notify('Published. Customers now personalise this version.', 'ok');
      } catch (err) {
        notify(messageOf(err, 'Publishing failed.'), 'error');
      } finally {
        setBusy(false);
      }
    }
    async function changeOrderMode(orderMode) {
      setBusy(true);
      try {
        const result = await studioApi.setOrderMode(template.templateUuid, orderMode);
        setTemplate(t => ({ ...t, orderMode: result.orderMode }));
        notify(result.orderMode === 'whatsapp' ? 'Customers will send this order on WhatsApp.' : 'Customers will place this order online.', 'ok');
      } catch (err) {
        notify(messageOf(err, 'The ordering option could not be changed.'), 'error');
      } finally {
        setBusy(false);
      }
    }
    return (
      <div>
        <h3>Product template</h3>
        {!template ? <p className="sks-note">Loading template…</p> : (
          <>
            <p><span className={'sks-badge' + (template.status === 'published' ? ' green' : ' grey')}>{template.status === 'published' ? 'Published' : 'Draft'}</span></p>
            <p className="sks-note">Customer-editable layers: <strong>{editable}</strong>. Select a layer and use “Customer permissions” in the right panel to choose what customers may change.</p>
            {published && <p className="sks-note">{upToDate ? 'Customers see the current version.' : 'You have changes customers do not see yet.'}</p>}
            <button type="button" className="sks-btn primary" disabled={busy || !editable} onClick={publish}>{busy ? 'Publishing…' : published ? 'Publish latest changes' : 'Publish template'}</button>
            {!editable && <p className="sks-note">Mark at least one layer as customer-editable before publishing.</p>}
            <label className="sks-label" style={{ marginTop: 14 }}>How customers order
              <select className="sks-input" value={template.orderMode ?? 'online'} disabled={busy} onChange={e => changeOrderMode(e.target.value)}>
                <option value="online">Online order (saved with tracking)</option>
                <option value="whatsapp">Send the order on WhatsApp</option>
              </select>
            </label>
            <p className="sks-note">Either way, customers fill in their details and check the preview first, and the order is saved here before WhatsApp opens.</p>
          </>
        )}
      </div>
    );
  }

  async function createTemplate() {
    if (!product) return;
    setBusy(true);
    try {
      if (!(await save())) return;
      const result = await studioApi.createTemplate({ productUuid: product.productUuid, title: (head?.title || 'Template') + ' – ' + product.title, document: ctrl.serialize() });
      notify('Template created for ' + product.title + '. Opening it now.', 'ok');
      onOpen?.(result.design.designUuid);
    } catch (err) {
      notify(messageOf(err, 'The template could not be created.'), 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <h3>Make a product template</h3>
      <p className="sks-note">A template is the master design customers personalise for a product. This copies the current design; the original stays as it is.</p>
      <label className="sks-label">Find product
        <input className="sks-input" value={query} onChange={e => { setQuery(e.target.value); setProduct(null); }} placeholder="Type a product name" />
      </label>
      <ul className="sks-list" style={{ marginTop: 6 }}>
        {results.map(p => (
          <li key={p.productUuid} className={product?.productUuid === p.productUuid ? 'active' : ''}>
            <button type="button" className="grow" onClick={() => setProduct(p)}>{p.title}</button>
          </li>
        ))}
      </ul>
      {query.trim().length >= 2 && !results.length && <p className="sks-note">No matching products with a product ID.</p>}
      <button type="button" className="sks-btn primary" style={{ marginTop: 8 }} disabled={!product || busy} onClick={createTemplate}>{busy ? 'Creating…' : 'Create template'}</button>
    </div>
  );
}

// ---- text & elements -----------------------------------------------------------------

const TEXT_PRESETS = [
  { label: 'Add a heading', style: { fontSize: 22, fontWeight: 700 }, options: { text: 'Heading', fontSize: 36, fontWeight: 'bold', fontFamily: 'Playfair Display' } },
  { label: 'Add a subheading', style: { fontSize: 17, fontWeight: 600 }, options: { text: 'Subheading', fontSize: 22, fontFamily: 'Poppins' } },
  { label: 'Add body text', style: { fontSize: 14 }, options: { text: 'Add your text here', fontSize: 12, fontFamily: 'Noto Sans' } },
  { label: 'हिंदी शीर्षक जोड़ें', style: { fontSize: 18 }, options: { text: 'शुभ विवाह', fontSize: 32, fontFamily: 'Noto Serif Devanagari', fill: '#7f1d1d' } },
  { label: 'मराठी मजकूर जोडा', style: { fontSize: 15 }, options: { text: 'शुभ मंगल सावधान', fontSize: 20, fontFamily: 'Tiro Devanagari Marathi', fill: '#7f1d1d' } },
  { label: 'Script / calligraphy', style: { fontSize: 18, fontStyle: 'italic' }, options: { text: 'With love', fontSize: 30, fontFamily: 'Great Vibes', fill: '#9a3412' } },
];

function TextPanel({ ctrl }) {
  return (
    <div>
      <h3>Text</h3>
      {TEXT_PRESETS.map(p => (
        <button key={p.label} type="button" className="sks-textadd" style={p.style} onClick={() => ctrl.addText(p.options)}>{p.label}</button>
      ))}
      <p className="sks-note">Double-click text on the page to type. Hindi and Marathi fonts are chosen automatically when you type Devanagari.</p>
    </div>
  );
}

const SHAPES = [
  ['rect', 'Rectangle', <svg key="r" width="44" height="32"><rect x="2" y="2" width="40" height="28" fill="#c8b6f2" /></svg>],
  ['rounded', 'Rounded', <svg key="rr" width="44" height="32"><rect x="2" y="2" width="40" height="28" rx="7" fill="#c8b6f2" /></svg>],
  ['ellipse', 'Ellipse', <svg key="e" width="44" height="32"><ellipse cx="22" cy="16" rx="20" ry="14" fill="#c8b6f2" /></svg>],
  ['triangle', 'Triangle', <svg key="t" width="44" height="32"><polygon points="22,2 42,30 2,30" fill="#c8b6f2" /></svg>],
  ['line', 'Line', <svg key="l" width="44" height="32"><line x1="2" y1="16" x2="42" y2="16" stroke="#2d1b4e" strokeWidth="3" /></svg>],
];

function ElementsPanel({ ctrl }) {
  return (
    <div>
      <h3>Shapes</h3>
      <div className="sks-tiles">
        {SHAPES.map(([key, label, icon]) => (
          <button key={key} type="button" className="sks-tile" aria-label={'Add ' + label} onClick={() => ctrl.addShape(key)}>{icon}<span>{label}</span></button>
        ))}
      </div>
      <p className="sks-note">Change colours, borders and corner radius in the right panel. Decorative artwork (borders, motifs) can be placed from Images.</p>
    </div>
  );
}

// ---- media -------------------------------------------------------------------------

function MediaPanel({ notify, onPick, title }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ items: [], more: false, busy: true, error: '' });
  useEffect(() => {
    let live = true;
    setState(s => ({ ...s, busy: true, error: '' }));
    const t = setTimeout(() => {
      api.get('/api/assets', { params: { q, page } })
        .then(r => live && setState({ items: r.data.items || [], more: Boolean(r.data.hasMore), busy: false, error: '' }))
        .catch(err => live && setState({ items: [], more: false, busy: false, error: messageOf(err, 'The media library could not be loaded.') }));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q, page]);
  async function pick(asset) {
    try {
      await onPick(asset);
    } catch (err) {
      notify(err?.message || 'This image could not be placed.', 'error');
    }
  }
  return (
    <div>
      <h3>{title}</h3>
      <input className="sks-input" aria-label="Search media" placeholder="Search media" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} />
      {state.error && <div className="sks-alert" role="alert">{state.error}</div>}
      {state.busy ? <p className="sks-note" role="status">Loading media…</p> : (
        <div className="sks-grid2" style={{ marginTop: 8 }}>
          {state.items.map(asset => {
            const preview = safeMediaUrls(asset.originalUrl, 'image').preview;
            return (
              <button key={asset._id || asset.assetUuid} type="button" className="sks-tile" style={{ aspectRatio: 'auto', gap: 2 }} onClick={() => pick(asset)} title={(asset.name || 'Image') + ' · ' + asset.width + ' × ' + asset.height}>
                {preview ? <img src={preview} alt="" loading="lazy" style={{ width: '100%', height: 90, objectFit: 'contain' }} /> : <span>No preview</span>}
                <small style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{asset.name || 'Image'}</small>
              </button>
            );
          })}
          {!state.items.length && !state.error && <p className="sks-note">No images yet. Upload one from the Uploads tab.</p>}
        </div>
      )}
      <div className="sks-row" style={{ marginTop: 8 }}>
        <button type="button" className="sks-btn small" disabled={page === 1 || state.busy} onClick={() => setPage(p => p - 1)}>Previous</button>
        <button type="button" className="sks-btn small" disabled={!state.more || state.busy} onClick={() => setPage(p => p + 1)}>Next</button>
      </div>
    </div>
  );
}

function UploadPanel({ ctrl, notify }) {
  const { busy, upload } = useUpload(ctrl, notify);
  const [over, setOver] = useState(false);
  return (
    <div>
      <h3>Upload</h3>
      <div
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files?.[0]); }}
        style={{ border: '2px dashed ' + (over ? '#6d4bd8' : '#e4def2'), borderRadius: 12, padding: 16, textAlign: 'center', marginBottom: 8 }}
      >
        <p className="sks-note">Drop a photo or artwork here</p>
        <UploadButton busy={busy} onFile={f => upload(f)} />
      </div>
      <p className="sks-note">JPG, PNG or WebP up to 10 MB. Originals are kept at full resolution in the media library; the editor shows a lighter preview and exports use the original.</p>
    </div>
  );
}

// ---- background ----------------------------------------------------------------------

function BackgroundPanel({ ctrl, notify }) {
  const page = ctrl.doc.pages[ctrl.pageIndex];
  const color = page.background?.color ?? '#ffffff';
  const [picking, setPicking] = useState(false);
  return (
    <div>
      <h3>Background colour</h3>
      <div className="sks-swatches">
        {SWATCHES.map(c => <button key={c} type="button" className="sks-swatch" style={{ background: c, outline: c === color ? '2px solid #6d4bd8' : undefined }} aria-label={'Background ' + c} onClick={() => ctrl.setBackground({ color: c })} />)}
      </div>
      <label className="sks-label" style={{ marginTop: 8 }}>Custom colour
        <input type="color" value={color.slice(0, 7)} onChange={e => ctrl.setBackground({ color: e.target.value })} />
      </label>
      <h3>Background image</h3>
      <p className="sks-note">Covers the full page including bleed.</p>
      {page.background?.assetUuid && <button type="button" className="sks-btn danger" onClick={() => ctrl.setBackground({ assetUuid: null })}>Remove background image</button>}
      <button type="button" className="sks-btn" style={{ marginLeft: 4 }} onClick={() => setPicking(p => !p)}>{picking ? 'Close library' : 'Choose image'}</button>
      {picking && (
        <MediaPanel notify={notify} title="Choose background" onPick={async asset => {
          const record = ctrl.rememberAsset(asset);
          await ctrl.setBackground({ assetUuid: record.assetUuid });
          setPicking(false);
        }} />
      )}
    </div>
  );
}

// ---- pages -------------------------------------------------------------------------------

function PagesPanel({ ctrl }) {
  const pages = ctrl.doc.pages;
  return (
    <div>
      <h3>Pages ({pages.length})</h3>
      <ul className="sks-list">
        {pages.map((page, i) => (
          <li key={page.id} className={i === ctrl.pageIndex ? 'active' : ''}>
            <button type="button" className="grow" onClick={() => ctrl.gotoPage(i)} aria-current={i === ctrl.pageIndex ? 'page' : undefined}>{i + 1}. {page.name}</button>
            <select aria-label={'Side of ' + page.name} value={page.side} onChange={e => ctrl.updatePage(i, { side: e.target.value })} className="sks-input" style={{ width: 74, padding: '2px 4px' }}>
              <option value="front">Front</option>
              <option value="back">Back</option>
            </select>
            <button type="button" className="sks-btn small" aria-label="Move page up" disabled={i === 0} onClick={() => ctrl.movePage(i, -1)}>↑</button>
            <button type="button" className="sks-btn small" aria-label="Move page down" disabled={i === pages.length - 1} onClick={() => ctrl.movePage(i, 1)}>↓</button>
          </li>
        ))}
      </ul>
      <label className="sks-label" style={{ marginTop: 10 }}>Name of the current page
        <input className="sks-input" key={pages[ctrl.pageIndex].id} defaultValue={pages[ctrl.pageIndex].name} maxLength={60}
          onBlur={e => e.target.value.trim() && ctrl.updatePage(ctrl.pageIndex, { name: e.target.value.trim() })} />
      </label>
      <div className="sks-row" style={{ marginTop: 8 }}>
        <button type="button" className="sks-btn" onClick={() => ctrl.addPage()} disabled={pages.length >= 48}>Add page</button>
        <button type="button" className="sks-btn" onClick={() => ctrl.duplicatePage()} disabled={pages.length >= 48}>Duplicate</button>
        <button type="button" className="sks-btn danger" disabled={pages.length <= 1} onClick={() => { if (window.confirm('Delete "' + pages[ctrl.pageIndex].name + '"?')) ctrl.deletePage(); }}>Delete</button>
      </div>
      <p className="sks-note">Use Front/Back for two-sided cards; the print sheet planner mirrors backs for duplex printing.</p>
    </div>
  );
}

// ---- print sheet ----------------------------------------------------------------------------

const SHEETS = [['SRA3', 'SRA3 (320 × 450 mm)'], ['A3', 'A3 (297 × 420 mm)'], ['A4', 'A4 (210 × 297 mm)'], ['12x18', '12 × 18 in'], ['13x19', '13 × 19 in']];

function SheetPreview({ plan }) {
  const { sheet, placements } = plan;
  return (
    <svg className="sks-sheet-svg" viewBox={'0 0 ' + sheet.w + ' ' + sheet.h} role="img" aria-label={'Sheet layout with ' + placements.length + ' items'}>
      <rect x="0" y="0" width={sheet.w} height={sheet.h} fill="#fff" stroke="#c9c2dd" strokeWidth="1" />
      {placements.map((p, i) => (
        <g key={i}>
          <rect x={p.x} y={p.y} width={p.w} height={p.h} fill="#fde7e7" />
          <rect x={p.trim.x} y={p.trim.y} width={p.trim.w} height={p.trim.h} fill="#ede7fd" stroke="#6d4bd8" strokeWidth="0.6" />
        </g>
      ))}
    </svg>
  );
}

function PrintPanel({ ctrl }) {
  const [form, setForm] = useState({ preset: 'SRA3', quantity: 100, margin: 5, gap: 3, cropMarks: true, duplex: false });
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const size = ctrl.sizeMm();
  const report = useMemo(() => ctrl.resolution(), [ctrl, ctrl.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const twoSided = ctrl.doc.pages.some(p => p.side === 'back');
  const set = patch => setForm(f => ({ ...f, ...patch }));
  async function run() {
    setBusy(true);
    setError('');
    try {
      const result = await studioApi.printPlan({
        sheet: { preset: form.preset }, item: { w: size.w, h: size.h, bleed: size.bleed },
        quantity: Math.max(1, Math.round(Number(form.quantity) || 1)), margin: Number(form.margin), gapX: Number(form.gap), gapY: Number(form.gap),
        cropMarks: form.cropMarks, duplex: form.duplex,
      });
      setPlan(result);
    } catch (err) {
      setPlan(null);
      setError(messageOf(err, 'The sheet plan could not be calculated.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <h3>Print sheet planner</h3>
      <p className="sks-note">Artwork {round(size.w, 1)} × {round(size.h, 1)} mm{size.bleed ? ', ' + round(size.bleed, 1) + ' mm bleed' : ''}.</p>
      <label className="sks-label">Sheet
        <select className="sks-input" value={form.preset} onChange={e => set({ preset: e.target.value })}>{SHEETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </label>
      <div className="sks-grid3" style={{ marginTop: 6 }}>
        <label className="sks-label">Quantity<input className="sks-input" type="number" min="1" value={form.quantity} onChange={e => set({ quantity: e.target.value })} /></label>
        <label className="sks-label">Margin mm<input className="sks-input" type="number" min="0" step="0.5" value={form.margin} onChange={e => set({ margin: e.target.value })} /></label>
        <label className="sks-label">Gap mm<input className="sks-input" type="number" min="0" step="0.5" value={form.gap} onChange={e => set({ gap: e.target.value })} /></label>
      </div>
      <label className="sks-check"><input type="checkbox" checked={form.cropMarks} onChange={e => set({ cropMarks: e.target.checked })} /> Crop marks</label>
      <label className="sks-check"><input type="checkbox" checked={form.duplex} onChange={e => set({ duplex: e.target.checked })} /> Two-sided (duplex){!twoSided && form.duplex ? ' – no back page yet' : ''}</label>
      <button type="button" className="sks-btn primary" onClick={run} disabled={busy}>{busy ? 'Calculating…' : 'Plan sheets'}</button>
      {error && <div className="sks-alert" role="alert">{error}</div>}
      {plan && (
        <div style={{ marginTop: 10 }}>
          <SheetPreview plan={plan} />
          <p className="sks-note"><strong>{plan.perSheet}</strong> per sheet ({plan.cols} × {plan.rows}{plan.rotated ? ', rotated' : ''}, {plan.sheet.orientation}) · <strong>{plan.sheets}</strong> sheet{plan.sheets === 1 ? '' : 's'} · {plan.spare} spare · {plan.utilization}% of the sheet used.</p>
          {plan.back && <p className="sks-note">Back side is mirrored for {form.duplex ? 'long-edge' : ''} duplex so fronts and backs line up.</p>}
          <p className="sks-note">This is a layout plan. Sheet files for the press are produced by the production export.</p>
        </div>
      )}
      <h3>Image resolution</h3>
      {!report.length ? <p className="sks-note">No photos on this page.</p> : (
        <ul className="sks-list">
          {report.map(r => (
            <li key={r.id}><span className="grow">{r.name || 'Image'}</span><span className={'sks-badge' + (r.effectiveDpi >= 300 ? ' green' : r.effectiveDpi >= 150 ? ' grey' : '')}>{r.effectiveDpi} DPI</span></li>
          ))}
        </ul>
      )}
      <p className="sks-note">300 DPI or more prints sharp; below 150 DPI may look soft. DPI here is measured from the original image at its printed size.</p>
    </div>
  );
}
