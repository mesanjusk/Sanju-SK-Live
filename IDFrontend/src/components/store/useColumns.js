import { useEffect, useState } from 'react';

// Pinterest-style column count from the viewport width.
const columnsFor = (w) => (w >= 1500 ? 6 : w >= 1200 ? 5 : w >= 960 ? 4 : w >= 640 ? 3 : 2);

export function useColumns() {
  const [n, setN] = useState(() => (typeof window === 'undefined' ? 2 : columnsFor(window.innerWidth)));
  useEffect(() => {
    const on = () => setN(columnsFor(window.innerWidth));
    window.addEventListener('resize', on, { passive: true });
    return () => window.removeEventListener('resize', on);
  }, []);
  return n;
}

/**
 * Deal items into columns left to right, always onto the shortest column, so
 * the grid reads like Pinterest and new pages never move cards already shown.
 */
export function dealColumns(items, n, heightOf) {
  const cols = Array.from({ length: n }, () => ({ h: 0, items: [] }));
  for (const item of items) {
    let best = cols[0];
    for (const c of cols) if (c.h < best.h - 0.01) best = c;
    best.items.push(item);
    best.h += heightOf(item);
  }
  return cols.map((c) => c.items);
}
