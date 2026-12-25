import { useMemo, useRef, useState } from 'react';
import { FaArrowDown, FaArrowUp, FaCloudUploadAlt, FaImage, FaLock, FaPlus, FaShapes, FaFont } from 'react-icons/fa';
import { MAX_BOXES, isMedia, pageOf } from '../printLayout.mjs';
import { PrintPage, ShapeArt, textStyle } from './PrintPage.jsx';
import { shapeGroups, shapeOf } from './shapes.mjs';
import { STYLES, applyStyle } from './styles.mjs';
import { qrLink } from './QrArt.jsx';

export const COLORS = [
  '#202020', '#545454', '#a6a6a6', '#ffffff', '#8b0000', '#e60023', '#ff6f61', '#ff9f1c', '#ffd60a',
  '#b8860b', '#d4af37', '#fff8e7', '#0b6e4f', '#2e8b57', '#00a3ad', '#1f3a93', '#3d7bf7', '#6a1b9a', '#c2185b', '#5d4037',
];
export const DRAG_TYPE = 'application/x-sk-print';
const dragProps = (data) => ({ draggable: true, onDragStart: (e) => { e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(data)); e.dataTransfer.effectAllowed = 'copy'; } });

const EFFECTS = [['', 'None'], ['shadow', 'Shadow'], ['lift', 'Lift'], ['hollow', 'Hollow'], ['glow', 'Glow'], ['highlight', 'Highlight']];
const ADD_TEXT = [
  ['heading', 'Add a heading', { size: 8, bold: true }],
  ['subheading', 'Add a subheading', { size: 5, bold: true }],
  ['body', 'Add a little bit of body text', { size: 3.2, bold: false }],
];
const ALIGN_PAGE = [['left', 'Left'], ['center', 'Centre'], ['right', 'Right'], ['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']];

export function Swatches({ value, onChange, label, used = [], children }) {
  const row = (list) => list.map((c) => (
    <button type="button" key={c} role="radio" aria-checked={value === c} aria-label={c} title={c} style={{ background: c }} onClick={() => onChange(c)} />
  ));
  return (
    <>
      {used.length > 0 && <><h3 className="sk-ed-sub">In this design</h3><div className="sk-ed-swatches" role="radiogroup" aria-label={label + ' used in this design'}>{row(used)}</div><h3 className="sk-ed-sub">All colours</h3></>}
      <div className="sk-ed-swatches" role="radiogroup" aria-label={label}>
        <label className="sk-ed-custom" title="Pick any colour">
          <input type="color" value={value || '#ffffff'} onChange={(e) => onChange(e.target.value, true)} aria-label={'Pick any colour: ' + label} />
        </label>
        {children}
        {row(COLORS)}
      </div>
    </>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, unit = '' }) {
  return (
    <label className="sk-ed-slider"><span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <output>{Math.round(value * 100) / 100}{unit}</output>
    </label>
  );
}

export function DesignPanel({ ed }) {
  const { doc, page, images, aspect, fieldSet, commit, setSel } = ed;
  const current = doc.pages[page];
  const options = { page, fieldSet, aspect, hasPhoto: Boolean(images[current.img]) };
  const previews = useMemo(() => STYLES.map((style) => [style, applyStyle(doc, style, options)]), [doc, page, aspect, images, fieldSet]);
  const setPage = (patch, merge) => commit({ ...doc, pages: doc.pages.map((p, i) => (i === page ? { ...p, ...patch } : p)) }, merge);
  return (
    <>
      <h3 className="sk-ed-sub">Styles for this page</h3>
      <div className="sk-ed-thumbs">
        {previews.map(([style, preview]) => (
          <button type="button" key={style.id} aria-label={'Use style ' + style.name} onClick={() => { commit(preview); setSel([]); }}>
            <PrintPage doc={preview} index={page} images={images} photos={ed.photos} fontOf={ed.fontOf} labelOf={ed.labelOf} aspect={aspect} />
            <small>{style.name}</small>
          </button>
        ))}
      </div>
      <h3 className="sk-ed-sub">Background</h3>
      {images.length > 0 && (
        <div className="sk-ed-thumbs is-small">
          {images.map((src, i) => (
            <button type="button" key={src} className={!current.bg && i === current.img ? 'is-active' : ''} aria-pressed={!current.bg && i === current.img}
              onClick={() => setPage({ img: i, bg: '' })} aria-label={`Design photo ${i + 1}`}><img src={src} alt="" loading="lazy" /></button>
          ))}
        </div>
      )}
      <Swatches label="Background colour" value={current.bg} onChange={(bg, live) => setPage({ bg }, live && 'bg')} />
      <button type="button" className="sk-ed-wide" onClick={ed.resetText}>Reset text to the starting layout</button>
      <p className="sk-muted sk-ed-note">Our designer prepares the final artwork from your design and sends you a proof before printing.</p>
    </>
  );
}

export function TextPanel({ ed, languages }) {
  const { doc, page, full } = ed;
  const texts = doc.layout.filter((b) => !isMedia(b) && pageOf(b) === page);
  const missing = ed.fieldSet.filter(([k]) => !doc.layout.some((b) => b.k === k));
  return (
    <>
      {languages}
      <div className="sk-ed-addtext">
        {ADD_TEXT.map(([id, label, style]) => (
          <button type="button" key={id} className={'is-' + id} disabled={full} {...dragProps({ text: label, style })} onClick={() => ed.addText(label, style)}>{label}</button>
        ))}
      </div>
      {texts.length > 0 && <h3 className="sk-ed-sub">Your wording</h3>}
      {texts.map((b) => {
        const value = doc.fields[b.k] || '';
        const Field = ed.fieldSet.find(([k]) => k === b.k)?.[2] || value.includes('\n') ? 'textarea' : 'input';
        return (
          <label key={b.k} className={'sk-store-field' + (ed.sel.includes(b.k) ? ' is-selected' : '')}>{ed.labelOf(b.k)}
            <Field rows={Field === 'textarea' ? 3 : undefined} data-field={b.k} maxLength={600} value={value} lang={doc.language}
              onChange={(e) => ed.setField(b.k, e.target.value)} onFocus={() => ed.setSel([b.k])} />
          </label>
        );
      })}
      {missing.length > 0 && (
        <div className="sk-ed-chips">
          {missing.map(([k, label]) => <button type="button" key={k} disabled={full} onClick={() => ed.addBack(k)}><FaPlus aria-hidden="true" /> {label}</button>)}
        </div>
      )}
    </>
  );
}

function LocationQr({ ed }) {
  const selected = ed.boxes.length === 1 && ed.boxes[0].t === 'qr' ? ed.boxes[0] : null;
  const [url, setUrl] = useState(''), [error, setError] = useState('');
  const save = (e) => {
    e.preventDefault();
    const link = qrLink(url);
    if (!link) { setError('Paste the full link from Google Maps. It starts with https://'); return; }
    setError(''); setUrl('');
    if (selected) ed.patch([selected.k], { url: link }); else ed.addQr(link);
  };
  return (
    <form onSubmit={save}>
      <h3 className="sk-ed-sub">Location QR code</h3>
      <label className="sk-store-field">Google Maps link to the venue
        <input type="url" inputMode="url" maxLength={300} value={url} onChange={(e) => setUrl(e.target.value)} placeholder={selected?.url || 'https://maps.app.goo.gl/…'} />
      </label>
      {error && <p className="sk-error" role="alert">{error}</p>}
      <button type="submit" className="sk-ed-wide" disabled={!url.trim() || (!selected && ed.full)}>{selected ? 'Change this QR code' : 'Add QR code'}</button>
      <p className="sk-muted sk-ed-note">Scan it with your own phone before you approve the proof.</p>
    </form>
  );
}

export function ElementsPanel({ ed }) {
  return <>{ed.addQr && <LocationQr ed={ed} />}<Shapes ed={ed} /></>;
}
function Shapes({ ed }) {
  return shapeGroups().map(([group, names]) => (
    <section key={group}>
      <h3 className="sk-ed-sub">{group}</h3>
      <div className="sk-ed-shapes">
        {names.map((name) => {
          const s = shapeOf(name), ratio = (s.h || 1) / (s.w || 1);
          return (
            <button type="button" key={name} disabled={ed.full} title={s.label} aria-label={'Add ' + s.label} {...dragProps({ shape: name })} onClick={() => ed.addShape(name)}>
              <span style={{ height: `${Math.max(4, Math.min(100, ratio * 100))}%` }}><ShapeArt name={name} color="#3c3c43" border={s.line ? 1 : 0} /></span>
            </button>
          );
        })}
      </div>
    </section>
  ));
}

export function PhotosPanel({ ed }) {
  const input = useRef(null);
  const photos = Object.values(ed.photos);
  return (
    <>
      <button type="button" className="sk-ed-upload" disabled={ed.uploading} onClick={() => input.current.click()}><FaCloudUploadAlt aria-hidden="true" /> {ed.uploading ? 'Uploading…' : 'Upload photo or logo'}</button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) ed.upload(f); }} />
      <p className="sk-muted sk-ed-note">JPG, PNG or WebP up to 10 MB. You can also drop a file on the design or paste it. Only you and our studio can see your photos here.</p>
      {photos.length > 0 && (
        <div className="sk-ed-photos">
          {photos.map((p) => (
            <button type="button" key={p.assetUuid} disabled={ed.full} aria-label={'Add ' + (p.name || 'photo')} {...dragProps({ asset: p.assetUuid })} onClick={() => ed.addPhoto(p.assetUuid)}>
              <img src={p.url.replace('/image/upload/', '/image/upload/c_limit,w_300,q_auto,f_auto/')} alt="" loading="lazy" draggable="false" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export function FontsPanel({ ed, sample }) {
  const texts = ed.boxes.length ? ed.boxes.filter((b) => !isMedia(b)) : ed.doc.layout.filter((b) => !isMedia(b));
  return (
    <>
      {!ed.boxes.length && <p className="sk-muted sk-ed-note">No text selected, so the font changes all text.</p>}
      <div className="sk-ed-fonts" role="radiogroup" aria-label="Font">
        {ed.fonts.map((f) => {
          const on = texts.length > 0 && texts.every((b) => ed.fontOf(b) === f);
          return (
            <button type="button" key={f} role="radio" aria-checked={on} className={on ? 'is-active' : ''} onClick={() => ed.styleText({ font: f })}>
              <span style={{ fontFamily: `"${f}", serif` }} lang={ed.doc.language}>{sample}</span><small>{f}</small>
            </button>
          );
        })}
      </div>
    </>
  );
}

export function EffectsPanel({ ed }) {
  const box = ed.boxes.find((b) => !isMedia(b));
  if (!box) return null;
  const needsColor = ['shadow', 'glow', 'highlight'].includes(box.fx);
  return (
    <>
      <div className="sk-ed-effects" role="radiogroup" aria-label="Text effect">
        {EFFECTS.map(([fx, label]) => (
          <button type="button" key={label} role="radio" aria-checked={(box.fx || '') === fx} onClick={() => ed.styleText({ fx: fx || undefined })}>
            <span>{fx === 'highlight' ? <mark style={{ background: '#ffd60a' }}>Ag</mark> : <b style={{ ...textStyle({ color: '#3c3c43', fx, bold: true }, 'Poppins'), fontSize: 30 }}>Ag</b>}</span>{label}
          </button>
        ))}
      </div>
      {needsColor && <Swatches label="Effect colour" value={box.fxc} onChange={(fxc, live) => ed.styleText({ fxc }, live && 'fxc')} />}
    </>
  );
}

export function AdjustPanel({ ed }) {
  const box = ed.boxes[0];
  if (!box) return null;
  const set = (patch) => ed.patch(ed.sel, patch, 'adjust:' + Object.keys(patch));
  const texts = ed.boxes.some((b) => !isMedia(b)), media = ed.boxes.filter((b) => isMedia(b) && b.t !== 'qr');
  const rounded = media.filter((b) => b.t === 'image' || b.s === 'square');
  return (
    <>
      <Slider label="Transparency" min={0} max={95} value={100 - box.op} unit="%" onChange={(v) => set({ op: 100 - v })} />
      {texts && <Slider label="Letter spacing" min={-10} max={60} value={box.ls ?? 0} onChange={(v) => ed.styleText({ ls: v }, 'ls')} />}
      {texts && <Slider label="Line spacing" min={0.7} max={2.5} step={0.05} value={box.lh ?? 1.25} onChange={(v) => ed.styleText({ lh: v }, 'lh')} />}
      {rounded.length > 0 && <Slider label="Round corners" min={0} max={50} value={rounded[0].rad} onChange={(v) => ed.patch(rounded.map((b) => b.k), { rad: v }, 'rad')} />}
      {media.length > 0 && <Slider label={shapeOf(media[0].s).line && media[0].t === 'shape' ? 'Line thickness' : 'Border'} min={0} max={5} step={0.1} value={media[0].bw} onChange={(v) => ed.patch(media.map((b) => b.k), { bw: v, bc: media[0].bc || '#202020' }, 'bw')} />}
      {media[0]?.bw > 0 && !(media[0].t === 'shape' && shapeOf(media[0].s).line)
        && <Swatches label="Border colour" value={media[0].bc} onChange={(bc, live) => ed.patch(media.map((b) => b.k), { bc }, live && 'bc')} />}
    </>
  );
}

export function LayersPanel({ ed }) {
  const { doc, page, sel } = ed;
  const layers = doc.layout.filter((b) => pageOf(b) === page).reverse();
  return (
    <>
      {sel.length > 0 && (
        <>
          <h3 className="sk-ed-sub">{sel.length > 1 ? 'Align to each other' : 'Align to page'}</h3>
          <div className="sk-ed-aligns">{ALIGN_PAGE.map(([id, label]) => <button type="button" key={id} onClick={() => ed.align(id)}>{label}</button>)}</div>
        </>
      )}
      <h3 className="sk-ed-sub">Layers, front to back</h3>
      {!layers.length && <p className="sk-muted sk-ed-note">Nothing on this page yet.</p>}
      <ul className="sk-ed-layers">
        {layers.map((b, i) => (
          <li key={b.k} className={sel.includes(b.k) ? 'is-active' : ''}>
            <button type="button" className="is-name" onClick={(e) => ed.setSel(e.shiftKey || e.ctrlKey || e.metaKey ? [...new Set([...sel, b.k])] : [b.k])}>
              {b.t === 'image' ? <FaImage aria-hidden="true" /> : b.t ? <FaShapes aria-hidden="true" style={{ color: b.color }} /> : <FaFont aria-hidden="true" />}
              <span>{b.t === 'image' ? ed.photos[b.asset]?.name || 'Photo' : b.t === 'qr' ? 'Location QR code' : b.t ? shapeOf(b.s).label : doc.fields[b.k] || ed.labelOf(b.k)}</span>
              {b.lock && <FaLock aria-label="Locked" />}
            </button>
            <button type="button" disabled={i === 0} aria-label="Bring forward" onClick={() => ed.layer([b.k], 'up')}><FaArrowUp aria-hidden="true" /></button>
            <button type="button" disabled={i === layers.length - 1} aria-label="Send backward" onClick={() => ed.layer([b.k], 'down')}><FaArrowDown aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
      <p className="sk-muted sk-ed-note">{doc.layout.length} of {MAX_BOXES} items used.</p>
    </>
  );
}
