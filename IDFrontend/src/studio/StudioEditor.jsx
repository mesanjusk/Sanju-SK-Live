import { useCallback, useEffect, useRef, useState } from 'react';
import { StudioController } from './studioController.js';
import { studioApi, messageOf } from './studioApi.js';
import StudioPanels, { PANELS } from './StudioPanels.jsx';
import StudioInspector from './StudioInspector.jsx';
import './studio.css';

const AUTOSAVE_MS = 4000;
const STATUS_TEXT = { loading: 'Loading…', saved: 'All changes saved', dirty: 'Unsaved changes', saving: 'Saving…', error: 'Not saved', conflict: 'Changed elsewhere' };

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const slug = text => (text || 'design').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'design';

export default function StudioEditor({ designUuid, onExit, onOpen }) {
  const hostRef = useRef(null), canvasRef = useRef(null), ctrlRef = useRef(null);
  const headRef = useRef(null), saveTimer = useRef(null), saving = useRef(null);
  const [, setVersion] = useState(0);
  const [head, setHead] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [panel, setPanel] = useState('text');
  const [leftOpen, setLeftOpen] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [template, setTemplate] = useState(null);
  const [savedAt, setSavedAt] = useState(0);

  const notify = useCallback((text, tone = 'info') => setNotice(text ? { text, tone } : null), []);

  const save = useCallback(async ({ autosave = false } = {}) => {
    const ctrl = ctrlRef.current, current = headRef.current;
    if (!ctrl?.doc || !current) return false;
    clearTimeout(saveTimer.current);
    if (saving.current) {
      await saving.current;
      if (ctrl.lastDocJson === headRef.current.savedJson) return headRef.current.revisionUuid;
    }
    const run = (async () => {
      const document = ctrl.serialize();
      const json = JSON.stringify(document);
      if (json === headRef.current.savedJson && autosave) { setStatus('saved'); return headRef.current.revisionUuid; }
      setStatus('saving');
      try {
        const result = await studioApi.saveDesign(current.designUuid, { expectedRevision: headRef.current.revision, document, autosave });
        headRef.current = { ...headRef.current, revision: result.revision, revisionUuid: result.revisionUuid, savedJson: json };
        setHead(h => ({ ...h, revision: result.revision, revisionUuid: result.revisionUuid }));
        setSavedAt(Date.now());
        setError('');
        setStatus(ctrl.lastDocJson === json ? 'saved' : 'dirty');
        return result.revisionUuid;
      } catch (err) {
        if (err?.response?.status === 409) {
          setStatus('conflict');
          setError(messageOf(err, 'This design changed elsewhere.') + ' Reload to see the latest version; your unsaved changes on this screen will be lost.');
        } else {
          setStatus('error');
          setError(messageOf(err, 'Saving failed. Check your connection and try again.'));
        }
        return false;
      }
    })();
    saving.current = run;
    try { return await run; } finally { saving.current = null; }
  }, []);

  const scheduleSave = useCallback(() => {
    setStatus(s => (s === 'conflict' ? s : 'dirty'));
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { if (headRef.current) save({ autosave: true }); }, AUTOSAVE_MS);
  }, [save]);

  const loadDesign = useCallback(async () => {
    const ctrl = ctrlRef.current;
    setStatus('loading');
    setError('');
    try {
      const design = await studioApi.getDesign(designUuid);
      await ctrl.load(design.document);
      headRef.current = { ...design, savedJson: JSON.stringify(ctrl.serialize()) };
      delete headRef.current.document;
      setHead(headRef.current);
      setStatus('saved');
      if (design.kind === 'template') {
        studioApi.templateFor(designUuid).then(r => setTemplate(r.template)).catch(() => setTemplate(null));
      } else setTemplate(null);
    } catch (err) {
      setStatus('error');
      setError(messageOf(err, 'This design could not be opened.'));
    }
  }, [designUuid]);

  useEffect(() => {
    const ctrl = new StudioController({
      onChange: v => setVersion(v),
      onDirty: () => scheduleSave(),
      // Design-scoped first (covers customer photos), then public library assets.
      resolveAssets: async uuids => {
        const found = await studioApi.designAssets(designUuid).catch(() => new Map());
        const rest = uuids.filter(id => !found.has(id));
        if (rest.length) for (const [id, asset] of await studioApi.resolveAssets(rest)) found.set(id, asset);
        return found;
      },
    });
    ctrlRef.current = ctrl;
    ctrl.mount(canvasRef.current, hostRef.current);
    loadDesign();
    return () => {
      clearTimeout(saveTimer.current);
      ctrl.dispose();
      ctrlRef.current = null;
    };
  }, [loadDesign, scheduleSave]);

  // Warn before leaving with unsaved work.
  useEffect(() => {
    const handler = e => {
      if (['dirty', 'saving', 'error'].includes(status)) { e.preventDefault(); e.returnValue = ''; }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [status]);

  // Keyboard shortcuts (ignored while typing in a field or editing text on canvas).
  useEffect(() => {
    const onKey = e => {
      const ctrl = ctrlRef.current;
      if (!ctrl?.doc) return;
      const tag = e.target?.tagName;
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || e.target?.isContentEditable;
      const editingText = ctrl.canvas?.getActiveObject()?.isEditing;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
      if (typing || editingText) return;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? ctrl.redo() : ctrl.undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); ctrl.redo(); return; }
      if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); ctrl.duplicateSelection(); return; }
      if (mod && e.key.toLowerCase() === 'g') { e.preventDefault(); e.shiftKey ? ctrl.ungroup() : ctrl.group(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (ctrl.selected().length) { e.preventDefault(); ctrl.deleteSelection(); } return; }
      const step = e.shiftKey ? 10 : 1;
      const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (moves[e.key] && ctrl.selected().length) { e.preventDefault(); ctrl.nudge(...moves[e.key]); }
      if (e.key === 'Escape') { ctrl.canvas.discardActiveObject(); ctrl.canvas.requestRenderAll(); ctrl.emit(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save]);

  async function exit() {
    if (['dirty', 'error'].includes(status)) {
      const ok = await save();
      if (!ok && !window.confirm('Your latest changes are not saved. Leave anyway?')) return;
    }
    onExit();
  }

  async function rename(title) {
    const clean = title.trim();
    if (!clean || clean === headRef.current?.title) { setHead(h => ({ ...h })); return; }
    try {
      const r = await studioApi.renameDesign(designUuid, clean);
      headRef.current = { ...headRef.current, title: r.title };
      setHead(h => ({ ...h, title: r.title }));
    } catch (err) {
      notify(messageOf(err, 'Rename failed.'), 'error');
    }
  }

  async function runExport(options) {
    setExportOpen(false);
    setBusy(true);
    notify('Preparing ' + options.format.toUpperCase() + ' at ' + options.dpi + ' DPI…');
    try {
      const ctrl = ctrlRef.current;
      const result = await ctrl.exportPage(options);
      const page = ctrl.pageIndex + 1;
      download(result.blob, slug(head?.title) + '-p' + page + '-' + options.dpi + 'dpi.' + options.format);
      const low = result.lowResolution;
      const base = 'Exported page ' + page + ': ' + result.width + ' × ' + result.height + ' px (RGB' + (options.format === 'pdf' ? ' raster PDF, not CMYK/PDF-X' : '') + ').';
      notify(low.length ? base + ' Warning: ' + low.length + ' image(s) print below 150 DPI and may look soft: ' + low.map(l => (l.name || 'image') + ' ' + l.effectiveDpi + ' DPI').join(', ') + '.' : base, low.length ? 'warn' : 'ok');
    } catch (err) {
      notify(err?.message || 'Export failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const ctrl = ctrlRef.current;
  const doc = ctrl?.doc;
  const pageCount = doc?.pages.length ?? 0;
  const zoomPct = Math.round((ctrl?.zoom ?? 1) * 100);

  return (
    <div className="sks sks-editor" role="application" aria-label="SK Design Studio editor">
      <header className="sks-top">
        <button type="button" className="sks-btn" onClick={exit} title="Back to designs">← Designs</button>
        <input
          className="sks-title" aria-label="Design name" key={head?.title ?? 'title'} defaultValue={head?.title ?? ''}
          maxLength={120} onBlur={e => rename(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        />
        {head && <span className={'sks-badge' + (head.kind === 'template' ? '' : ' grey')}>{head.kind === 'template' ? 'Product template' : 'Design'}</span>}
        {doc && <span className="sks-note">{doc.width} × {doc.height} {doc.unit}{doc.bleed ? ' + ' + doc.bleed + ' ' + doc.unit + ' bleed' : ''}</span>}
        <span className="sks-sep" />
        <button type="button" className="sks-btn icon" onClick={() => ctrl?.undo()} disabled={!ctrl?.history.canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
        <button type="button" className="sks-btn icon" onClick={() => ctrl?.redo()} disabled={!ctrl?.history.canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">↷</button>
        <span className="sks-sep" />
        <button type="button" className="sks-btn icon" aria-label="Zoom out" onClick={() => ctrl?.zoomTo(ctrl.zoom / 1.25)}>−</button>
        <span className="sks-note" aria-live="polite" style={{ minWidth: 44, textAlign: 'center' }}>{zoomPct}%</span>
        <button type="button" className="sks-btn icon" aria-label="Zoom in" onClick={() => ctrl?.zoomTo(ctrl.zoom * 1.25)}>+</button>
        <button type="button" className="sks-btn" onClick={() => ctrl?.zoomFit()}>Fit</button>
        <button type="button" className="sks-btn" aria-pressed={Boolean(ctrl?.preview)} onClick={() => ctrl?.setPreview(!ctrl.preview)} title="Hide guides and bleed">Preview</button>
        <span className="sks-spacer" />
        <span className={'sks-status' + (['error', 'conflict'].includes(status) ? ' error' : '')} role="status">{STATUS_TEXT[status]}</span>
        <button type="button" className="sks-btn" onClick={() => save()} disabled={status === 'loading' || status === 'saving' || status === 'conflict'}>Save</button>
        <div className="sks-menu">
          <button type="button" className="sks-btn primary" aria-haspopup="menu" aria-expanded={exportOpen} disabled={!doc || busy} onClick={() => setExportOpen(o => !o)}>{busy ? 'Exporting…' : 'Export'}</button>
          {exportOpen && doc && (
            <div className="sks-menu-pop" role="menu">
              {[150, 300, 600].map(dpi => {
                const size = ctrl.exportPixels(dpi);
                return <button key={dpi} type="button" role="menuitem" disabled={!size.ok} onClick={() => runExport({ format: 'png', dpi })}>PNG · {dpi} DPI <small className="sks-note">({size.px} × {size.py}{size.ok ? '' : ', too large'})</small></button>;
              })}
              <button type="button" role="menuitem" disabled={!ctrl.exportPixels(300).ok} onClick={() => runExport({ format: 'pdf', dpi: 300, cropMarks: true })}>Print PDF · 300 DPI with crop marks</button>
              <button type="button" role="menuitem" disabled={!ctrl.exportPixels(300).ok} onClick={() => runExport({ format: 'pdf', dpi: 300 })}>PDF · 300 DPI, no marks</button>
              <p className="sks-note" style={{ padding: '4px 9px', maxWidth: 260 }}>Exports the current page with bleed, in RGB. CMYK and PDF/X need the printer's ICC profile and are not available yet.</p>
            </div>
          )}
        </div>
      </header>

      <div className={'sks-body' + (leftOpen ? '' : ' left-closed sks-left-closed')}>
        <nav className="sks-rail" aria-label="Studio tools">
          {PANELS.map(p => (
            <button key={p.key} type="button" aria-pressed={leftOpen && panel === p.key} onClick={() => { if (panel === p.key) setLeftOpen(o => !o); else { setPanel(p.key); setLeftOpen(true); } }}>
              <span aria-hidden="true">{p.icon}</span>{p.label}
            </button>
          ))}
        </nav>
        <aside className="sks-left" aria-label="Tool panel">
          {ctrl && doc && <StudioPanels panel={panel} ctrl={ctrl} head={head} template={template} setTemplate={setTemplate} notify={notify} save={save} onOpen={onOpen} />}
        </aside>
        <main className="sks-stage" ref={hostRef}>
          <canvas ref={canvasRef} aria-label="Design canvas" />
          {status === 'loading' && <div className="sks-loading" role="status">Opening design…</div>}
          {pageCount > 0 && (
            <div className="sks-stage-foot">
              <button type="button" className="sks-btn small" aria-label="Previous page" disabled={ctrl.pageIndex === 0} onClick={() => ctrl.gotoPage(ctrl.pageIndex - 1)}>‹</button>
              <span>{doc.pages[ctrl.pageIndex]?.name} · {ctrl.pageIndex + 1}/{pageCount}</span>
              <button type="button" className="sks-btn small" aria-label="Next page" disabled={ctrl.pageIndex >= pageCount - 1} onClick={() => ctrl.gotoPage(ctrl.pageIndex + 1)}>›</button>
              <button type="button" className="sks-btn small" onClick={() => ctrl.addPage()}>+ Page</button>
            </div>
          )}
        </main>
        <aside className="sks-right" aria-label="Properties">
          {(error || notice) && (
            <div>
              {error && <div className="sks-alert" role="alert">{error} {status === 'conflict' && <button type="button" className="sks-btn small" onClick={loadDesign}>Reload</button>}</div>}
              {notice && <div className={'sks-alert ' + notice.tone} role="status">{notice.text} <button type="button" className="sks-btn small" onClick={() => setNotice(null)} aria-label="Dismiss">×</button></div>}
            </div>
          )}
          {ctrl && doc && <StudioInspector ctrl={ctrl} head={head} savedAt={savedAt} notify={notify} onRestored={loadDesign} />}
        </aside>
      </div>
    </div>
  );
}
