import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FONTS } from '../fonts.mjs';
import { PrintPage } from './PrintPage.jsx';
import { checkPrint } from './printCheck.mjs';

const latinFonts = FONTS.filter((f) => f.script === 'latin').map((f) => f.family);
const fontOk = (family, text) => { try { return document.fonts.check(`16px "${family}"`, text.slice(0, 40)); } catch { return true; } };

/**
 * Draws every page out of sight at a fixed width and measures what the
 * customer placed. Returns [node to render, result, run again].
 */
export function usePrintCheck({ doc, images, photos, fontOf, aspect, size, fieldSet, active = true }) {
  const ref = useRef(null), [result, setResult] = useState(null), [turn, setTurn] = useState(0);
  const sizeKey = size ? size.w + 'x' + size.h : '';
  useEffect(() => {
    if (!active || !doc || !ref.current) return undefined;
    let live = true;
    const t = setTimeout(async () => {
      // Ask for exactly the fonts in use, so a slow one is not reported as missing.
      await Promise.all(doc.layout.filter((b) => !b.t && doc.fields[b.k]).map((b) => document.fonts.load(`16px "${fontOf(b)}"`, doc.fields[b.k].slice(0, 40)).catch(() => {})));
      if (!live || !ref.current) return;
      const rects = {};
      for (const el of ref.current.querySelectorAll('[data-check]')) {
        const page = el.closest('.sk-ed-page').getBoundingClientRect(), r = el.getBoundingClientRect(), text = el.querySelector('.sk-ed-box-text');
        rects[el.dataset.check] = { l: ((r.left - page.left) / page.width) * 100, r: ((r.right - page.left) / page.width) * 100, t: ((r.top - page.top) / page.height) * 100, b: ((r.bottom - page.top) / page.height) * 100, wide: Boolean(text && text.scrollWidth > text.clientWidth + 2) };
      }
      const named = { ...doc, layout: doc.layout.map((b) => (b.t ? b : { ...b, font: fontOf(b) })) };
      setResult(checkPrint({ doc: named, rects, photos, size, aspect, fieldSet, fontOk, latinFonts }));
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [doc, photos, fontOf, aspect, sizeKey, fieldSet, active, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  const again = useCallback(() => setTurn((n) => n + 1), []);
  const node = useMemo(() => active && doc && (
    <div ref={ref} aria-hidden="true" className="sk-ed-measure">{doc.pages.map((_, i) => <PrintPage key={i} doc={doc} index={i} images={[]} photos={photos} fontOf={fontOf} aspect={aspect} />)}</div>
  ), [doc, photos, fontOf, aspect, active]);
  return [node, result, again];
}

const LEVEL = { fix: 'Fix', unknown: 'Not checked', look: 'Look at' };
export function CheckList({ result, onShow }) {
  if (!result) return <p className="sk-muted">Checking…</p>;
  return (
    <>
      {result.items.length === 0 && <p>No problems found.</p>}
      <ul className="sk-ed-checks">
        {result.items.map((i, n) => <li key={n} className={'is-' + i.level}><b>{LEVEL[i.level]}</b><span>{i.text}</span>{onShow && i.keys.length > 0 && <button type="button" onClick={() => onShow(i)}>Show</button>}</li>)}
      </ul>
    </>
  );
}
