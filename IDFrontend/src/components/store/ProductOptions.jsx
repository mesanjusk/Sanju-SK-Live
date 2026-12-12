import { useEffect, useState } from 'react';
import { fetchMisQuote, rupees } from '../mis/misCatalogueApi';

export const SERVICES = [
  ['card', 'Cards'], ['design', 'Designing'], ['printing', 'Printing'], ['packing', 'Packing'], ['nameLabel', 'Name labels'],
];

export function defaultOptions(product, saved) {
  const minQty = Math.max(1, Number(product?.pricing?.minQty) || Number(product?.minQty) || 1);
  return {
    qty: saved?.qty ?? (product?.kind === 'wedding_card' ? Math.max(100, minQty) : minQty),
    width: saved?.width ?? '', height: saved?.height ?? '', sizeUnit: saved?.sizeUnit ?? 'ft',
    selected: saved?.selected ?? ['card', 'design', 'printing', 'packing'],
    addons: saved?.addons ?? defaultAddons(product),
  };
}

// Add-on options (printing sides, lamination, frame…): start on each option's default choice.
export function defaultAddons(product) {
  const out = {};
  for (const o of product?.options || []) {
    const d = o.choices.find((c) => c.isDefault);
    if (d) out[o.optionUuid] = [d.choiceUuid];
  }
  return out;
}

const addonPrice = (c) => {
  const a = Number(c.amount) || 0;
  switch (c.priceType) {
    case 'per_piece': return `+${rupees(a)} each`;
    case 'per_sqft': return `+${rupees(a)}/sq ft`;
    case 'per_running_ft': return `+${rupees(a)}/running ft`;
    case 'flat': return `+${rupees(a)}`;
    case 'percent': return `+${a}%`;
    default: return '';
  }
};

export function optionsBody(product, o) {
  const body = { qty: Number(o.qty) };
  if (isSqft(product)) Object.assign(body, { width: Number(o.width), height: Number(o.height), sizeUnit: o.sizeUnit });
  if (product.kind === 'wedding_card') body.selected = o.selected;
  if (product.options?.length && o.addons && Object.keys(o.addons).length) body.addons = o.addons;
  return body;
}

const isSqft = (p) => (p.pricing?.pricingType || p.pricingType) === 'per_sqft';

/** Quantity / size / services with a live server price underneath. */
export default function ProductOptions({ product, value, onChange }) {
  const [quote, setQuote] = useState({ state: 'idle' });
  const sqft = isSqft(product);
  const wedding = product.kind === 'wedding_card';
  const set = (patch) => onChange({ ...value, ...patch });

  useEffect(() => {
    if (product.priceOnRequest) return undefined;
    if (!(Number(value.qty) >= 1) || (sqft && !(Number(value.width) > 0 && Number(value.height) > 0))) { setQuote({ state: 'idle' }); return undefined; }
    let live = true;
    setQuote((q) => ({ ...q, state: 'loading' }));
    const t = setTimeout(() => {
      fetchMisQuote({ productUuid: product.productUuid, ...optionsBody(product, value), nameLabelQty: Number(value.qty) })
        .then((result) => live && setQuote({ state: 'ready', result }))
        .catch((err) => live && setQuote({ state: 'error', message: err?.response?.data?.message || 'Price unavailable right now.' }));
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [product, value, sqft]);

  return (
    <div className="sk-store-options">
      <label className="sk-store-field">Quantity
        <input type="number" inputMode="numeric" min={product.pricing?.minQty || product.minQty || 1} step="1" value={value.qty} onChange={(e) => set({ qty: e.target.value })} />
      </label>
      {sqft && (
        <div className="sk-store-size">
          <label className="sk-store-field">Width<input type="number" inputMode="decimal" min="0" step="any" value={value.width} onChange={(e) => set({ width: e.target.value })} /></label>
          <label className="sk-store-field">Height<input type="number" inputMode="decimal" min="0" step="any" value={value.height} onChange={(e) => set({ height: e.target.value })} /></label>
          <label className="sk-store-field">Unit<select value={value.sizeUnit} onChange={(e) => set({ sizeUnit: e.target.value })}>{['ft', 'in', 'cm', 'mm'].map((u) => <option key={u}>{u}</option>)}</select></label>
        </div>
      )}
      {wedding && (
        <fieldset className="sk-store-services"><legend>Include</legend>
          {SERVICES.map(([key, label]) => (
            <label key={key} className={value.selected.includes(key) ? 'is-on' : ''}>
              <input type="checkbox" checked={value.selected.includes(key)}
                onChange={(e) => set({ selected: e.target.checked ? [...value.selected, key] : value.selected.filter((s) => s !== key) })} />{label}
            </label>
          ))}
        </fieldset>
      )}
      {(product.options || []).map((o) => {
        const picked = value.addons?.[o.optionUuid] || [];
        const many = o.selection === 'many';
        const pick = (id, on) => {
          const next = many ? (on ? [...picked, id] : picked.filter((x) => x !== id)) : (on ? [id] : (o.required ? picked : []));
          set({ addons: { ...(value.addons || {}), [o.optionUuid]: next } });
        };
        return (
          <fieldset key={o.optionUuid} className="sk-store-services"><legend>{o.name}</legend>
            {o.help && <p className="sk-muted">{o.help}</p>}
            {o.choices.map((c) => (
              <label key={c.choiceUuid} className={picked.includes(c.choiceUuid) ? 'is-on' : ''}>
                <input type={many ? 'checkbox' : 'radio'} name={'opt-' + o.optionUuid} checked={picked.includes(c.choiceUuid)}
                  onChange={(e) => pick(c.choiceUuid, e.target.checked)} onClick={(e) => { if (!many && !o.required && picked.includes(c.choiceUuid)) { e.preventDefault(); pick(c.choiceUuid, false); } }} />
                {c.label}{addonPrice(c) && <small> {addonPrice(c)}</small>}
              </label>
            ))}
          </fieldset>
        );
      })}
      {!product.priceOnRequest && (
        <div className="sk-store-quote" role="status" aria-live="polite">
          {quote.state === 'idle' && <span className="sk-muted">{sqft ? 'Enter a size to see the price' : 'Enter a quantity to see the price'}</span>}
          {quote.state === 'loading' && !quote.result && <span className="sk-muted">Working out your price…</span>}
          {quote.state === 'error' && <span className="sk-error">{quote.message}</span>}
          {quote.result && quote.state !== 'error' && (
            <>
              <span className="sk-muted">Estimated total{quote.result.gst > 0 ? ` incl. GST ${quote.result.gstPercent}%` : ''}</span>
              <strong>{rupees(quote.result.total)}</strong>
              {quote.result.lines?.length > 1 && (
                <ul className="sk-store-quote-lines">
                  {quote.result.lines.map((l) => <li key={l.label}><span>{l.label}</span><span>{rupees(l.total)}</span></li>)}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
