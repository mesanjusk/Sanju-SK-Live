import StorePin, { pinHeight } from './StorePin';
import { dealColumns, useColumns } from './useColumns';

export default function StoreMasonry({ products, label = 'Products' }) {
  const n = useColumns();
  const cols = dealColumns(products, n, pinHeight);
  return (
    <div className="sk-store-masonry" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }} aria-label={label} role="list">
      {cols.map((col, i) => (
        <div key={i} className="sk-store-col">
          {col.map((p) => <div role="listitem" key={p.productUuid}><StorePin product={p} /></div>)}
        </div>
      ))}
    </div>
  );
}

export function MasonrySkeleton({ count = 12 }) {
  const n = useColumns();
  const cols = dealColumns(Array.from({ length: count }, (_, i) => i), n, (i) => 1 + (i % 3) * 0.3);
  return (
    <div className="sk-store-masonry" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }} aria-busy="true" aria-label="Loading products">
      {cols.map((col, i) => (
        <div key={i} className="sk-store-col">
          {col.map((k) => <div key={k} className="sk-store-skeleton" style={{ aspectRatio: `1 / ${1 + (k % 3) * 0.3}` }} />)}
        </div>
      ))}
    </div>
  );
}
