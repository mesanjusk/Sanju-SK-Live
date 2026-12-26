import { useState } from 'react';
import { designName } from './designModel.mjs';
import { dealColumns, useColumns } from './useColumns';

const small = (url, width) => url.replace('/image/upload/', `/image/upload/c_limit,w_${width},q_auto,f_auto/`);
const STRIP = 12, STEP = 40;

/** Small pictures under the photo, to switch between an item's designs. */
export function DesignStrip({ designs, chosen, onChoose, onSeeAll }) {
  // The chosen design is always one of the pictures shown.
  const at = designs.indexOf(chosen), shown = at < STRIP ? designs.slice(0, STRIP) : [chosen, ...designs.slice(0, STRIP - 1)];
  return (
    <div className="sk-store-designs">
      <p id="sk-design-label">Choose design: <strong>{designName(chosen)}</strong></p>
      <div className="sk-store-design-strip" role="radiogroup" aria-labelledby="sk-design-label">
        {shown.map((d) => (
          <button type="button" key={d.designUuid} role="radio" aria-checked={d === chosen} aria-label={designName(d)} title={designName(d)} onClick={() => onChoose(d)}>
            <img src={small(d.images[0], 160)} alt="" loading="lazy" decoding="async" />
          </button>
        ))}
        {designs.length > STRIP && <button type="button" className="is-more" onClick={onSeeAll} aria-label={`See all ${designs.length} designs`}>All {designs.length}</button>}
      </div>
    </div>
  );
}

/** Every design of the item, in the same cards as the rest of the shop. */
export default function StoreDesigns({ designs, chosen, onChoose }) {
  const n = useColumns();
  const [limit, setLimit] = useState(STEP);
  const cols = dealColumns(designs.slice(0, limit), n, () => 1.25);
  return (
    <>
      <div className="sk-store-masonry" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }} role="list" aria-label="Designs">
        {cols.map((col, i) => (
          <div key={i} className="sk-store-col">
            {col.map((d) => (
              <div role="listitem" key={d.designUuid}>
                <button type="button" className={'sk-store-pin sk-store-design-pin' + (d === chosen ? ' is-chosen' : '')} aria-pressed={d === chosen} onClick={() => onChoose(d)}>
                  <span className="sk-store-pin-media">
                    <img src={small(d.images[0], 480)} alt={d.imageAlts?.[0] || ''} loading="lazy" decoding="async" />
                    {d.images.length > 1 && <span className="sk-store-pin-badge">{d.images.length} photos</span>}
                  </span>
                  <span className="sk-store-pin-text"><span className="sk-store-design-name">{designName(d)}</span></span>
                </button>
              </div>
            ))}
          </div>
        ))}
      </div>
      {designs.length > limit && <p className="sk-store-design-more"><button type="button" className="sk-store-btn" onClick={() => setLimit((l) => l + STEP)}>Show more designs</button></p>}
    </>
  );
}
