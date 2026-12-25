import { useCallback, useEffect, useRef, useState } from 'react';

const KEEP = 80;
const AUTOSAVE_MS = 1800;

/**
 * The open design with undo / redo and autosave. `persist(doc)` writes it to
 * the server. `docRef.current` is always the newest version, also between renders.
 */
export function usePrintDoc(persist) {
  const [doc, setDocState] = useState(null);
  const [hist, setHist] = useState({ past: [], future: [] });
  const [status, setStatus] = useState('saved');
  const docRef = useRef(null), histRef = useRef(hist), mergeRef = useRef('');
  const savedRef = useRef(null), queueRef = useRef(Promise.resolve()), persistRef = useRef(persist);
  persistRef.current = persist;

  const setLive = useCallback((next) => { docRef.current = next; setDocState(next); }, []);
  const setHistory = useCallback((next) => { histRef.current = next; setHist(next); }, []);
  const open = useCallback((first) => { savedRef.current = first; setLive(first); }, [setLive]);

  // commit() records an undo step. Typing or sliding on the same thing in one
  // burst (same merge key) is a single step, as in other editors.
  const remember = useCallback((snapshot) => {
    mergeRef.current = '';
    setHistory({ past: [...histRef.current.past.slice(1 - KEEP), snapshot], future: [] });
  }, [setHistory]);
  const commit = useCallback((next, merge = '') => {
    if (next === docRef.current) return;
    if (!(merge && merge === mergeRef.current)) remember(docRef.current);
    mergeRef.current = merge;
    setLive(next);
  }, [remember, setLive]);
  const undo = useCallback(() => {
    const { past, future } = histRef.current;
    if (!past.length) return;
    mergeRef.current = '';
    setHistory({ past: past.slice(0, -1), future: [docRef.current, ...future] });
    setLive(past.at(-1));
  }, [setHistory, setLive]);
  const redo = useCallback(() => {
    const { past, future } = histRef.current;
    if (!future.length) return;
    mergeRef.current = '';
    setHistory({ past: [...past, docRef.current], future: future.slice(1) });
    setLive(future[0]);
  }, [setHistory, setLive]);

  /** Save now, after any save already running. Resolves when stored; throws if it fails. */
  const save = useCallback((extra) => {
    const run = queueRef.current.catch(() => {}).then(async () => {
      const current = docRef.current;
      if (!extra && savedRef.current === current) return;
      setStatus('saving');
      try {
        await persistRef.current(current, extra);
        savedRef.current = current;
        setStatus(docRef.current === current ? 'saved' : 'dirty');
      } catch (error) {
        setStatus('error');
        throw error;
      }
    });
    queueRef.current = run;
    return run;
  }, []);

  useEffect(() => {
    if (!doc || doc === savedRef.current) return undefined;
    setStatus('dirty');
    const timer = setTimeout(() => save().catch(() => {}), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [doc, save]);

  const isDirty = useCallback(() => docRef.current !== savedRef.current, []);
  useEffect(() => {
    const warn = (e) => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  // Leaving with the browser's Back button must not lose the last change.
  useEffect(() => () => { if (isDirty()) save().catch(() => {}); }, [isDirty, save]);

  return { doc, docRef, hist, status, open, commit, remember, setLive, undo, redo, save, isDirty };
}
