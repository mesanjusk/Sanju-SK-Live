import { useState } from 'react';
import { Link } from 'react-router-dom';
import { designName } from './designModel.mjs';
import { dealColumns, useColumns } from './useColumns';

const small = (url, width) => url.replace('/image/upload/', `/image/upload/c_limit,w_${width},q_auto,f_auto/`);
const STRIP = 12, STEP = 40;

// Moving between designs replaces the address, so Back still leaves the item.
const page = (d) => ({ to: '/catalogue/' + d.productUuid, replace: true });

/** Small pictures under the photo, to switch between an item's designs. */
export function DesignStrip({ designs, chosen, onSeeAll }) {
  // The chosen design is always one of the pictures shown.
  const at = designs.indexOf(chosen), shown = at < STRIP ? designs.slice(0, STRIP) : [chosen, ...designs.slice(0, STRIP - 1)];
  return (
    <div className="sk-store-designs">
      <p id="sk-design-label">Choose design: <strong>{designName(chosen)}</strong></p>
      <div className="sk-store-design-strip" role="group" aria-labelledby="sk-design-label">
        {shown.map((d) => (
          <Link key={d.productUuid} {...page(d)} aria-current={d === chosen ? 'true' : undefined} aria-label={designName(d)} title={designName(d)}>
            <img src={small(d.image, 160)} alt="" loading="lazy" decoding="async" />
          </Link>
        ))}
        {designs.length > STRIP && <button type="button" className="is-more" onClick={onSeeAll} aria-label={`See all ${designs.length} designs`}>All {designs.length}</button>}
      </div>
    </div>
  );
}

/** Every design of the item, in the same cards as the rest of the shop. */
export default function StoreDesigns({ designs, chosen }) {
  const n = useColumns();
  const [limit, setLimit] = useState(STEP);
  const cols = dealColumns(designs.slice(0, limit), n, () => 1.25);
  return (
    <>
      <div className="sk-store-masonry" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }} role="list" aria-label="Designs">
        {cols.map((col, i) => (
          <div key={i} className="sk-store-col">
            {col.map((d) => (
              <div role="listitem" key={d.productUuid}>
                <Link {...page(d)} className={'sk-store-pin sk-store-design-pin' + (d === chosen ? ' is-chosen' : '')} aria-current={d === chosen ? 'true' : undefined}>
                  <span className="sk-store-pin-media">
                    <img src={small(d.image, 480)} alt={d.imageAlt || ''} loading="lazy" decoding="async" />
                    {d.photos > 1 && <span className="sk-store-pin-badge">{d.photos} photos</span>}
                  </span>
                  <span className="sk-store-pin-text"><span className="sk-store-design-name">{designName(d)}</span></span>
                </Link>
              </div>
            ))}
          </div>
        ))}
      </div>
      {designs.length > limit && <p className="sk-store-design-more"><button type="button" className="sk-store-btn" onClick={() => setLimit((l) => l + STEP)}>Show more designs</button></p>}
    </>
  );
}
