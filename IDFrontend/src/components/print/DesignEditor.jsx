import { useRef, useState } from 'react';
import DesignPreview from './DesignPreview';
import { saveDesignDraft } from './designDraft.mjs';
import './designEditor.css';

export default function DesignEditor({ productId, template, values, onChange, inCheckout = false, disabled = false, persistDraft = true }) {
  const [pageIndex, setPageIndex] = useState(0);
  const [history, setHistory] = useState({ undo: [], redo: [] });
  const [saveStatus, setSaveStatus] = useState('Drafts are saved in this browser.');
  const editingField = useRef(null);
  const [openGroup, setOpenGroup] = useState(null);
  const groupFor = field => /header|शीर्षक/i.test(field.label) ? 'Header' : /footer|तळटीप/i.test(field.label) ? 'Footer' : 'Edit Matter';
  const groups = ['Header', 'Footer', 'Edit Matter'].filter(group => template.pages.some(item => item.fields.some(field => groupFor(field) === group)));
  const page = template.pages[pageIndex];

  function apply(nextValues) {
    onChange(nextValues);
    if (!persistDraft) return;
    const saved = saveDesignDraft(productId, template, nextValues);
    setSaveStatus(saved ? 'Draft saved in this browser.' : 'Browser storage is unavailable.');
  }

  function edit(fieldId, value) {
    if (editingField.current !== fieldId) {
      setHistory({ undo: [...history.undo.slice(-49), values], redo: [] });
      editingField.current = fieldId;
    }
    apply({ ...values, [fieldId]: value });
  }

  function restore(direction) {
    const opposite = direction === 'undo' ? 'redo' : 'undo';
    const snapshots = history[direction];
    const nextValues = snapshots.at(-1);
    if (!nextValues) return;
    editingField.current = null;
    setHistory({ [direction]: snapshots.slice(0, -1), [opposite]: [...history[opposite], values] });
    apply(nextValues);
  }

  return (
    <section className="sk-design-editor" aria-label="Personalise your design">
      {!inCheckout && <header className="sk-design-editor-toolbar">
        <h2>Personalise your design</h2>
        <div>
          <button type="button" onClick={() => restore('undo')} disabled={disabled || !history.undo.length}>Undo</button>
          <button type="button" onClick={() => restore('redo')} disabled={disabled || !history.redo.length}>Redo</button>
        </div>
      </header>}
      {inCheckout && <DesignPreview template={template} values={values} pageIndex={pageIndex} />}
      {inCheckout && template.pages.length > 1 && <>
        <div className="sk-personalise-nav">
          <button type="button" aria-label="Previous page" onClick={() => setPageIndex(i => (i + template.pages.length - 1) % template.pages.length)}>‹</button>
          <select aria-label="Preview page" value={pageIndex} onChange={event => setPageIndex(Number(event.target.value))}>{template.pages.map((_, index) => <option key={index} value={index}>Page {index + 1}</option>)}</select>
          <button type="button" aria-label="Next page" onClick={() => setPageIndex(i => (i + 1) % template.pages.length)}>›</button>
        </div>
        <div className="sk-personalise-dots">{template.pages.map((_, index) => <button type="button" key={index} aria-label={'Page ' + (index + 1)} aria-pressed={index === pageIndex} onClick={() => setPageIndex(index)} />)}</div>
      </>}
      {inCheckout && <div className="sk-personalise-groups">{groups.map(group => <button type="button" key={group} aria-expanded={openGroup === group} disabled={disabled} onClick={() => setOpenGroup(current => current === group ? null : group)}>✎ {group}</button>)}</div>}
      {!inCheckout && template.pages.length > 1 && (
        <label className="sk-design-editor-page">
          Preview page
          <select value={pageIndex} onChange={event => setPageIndex(Number(event.target.value))}>
            {template.pages.map((_, index) => <option key={index} value={index}>Page {index + 1}</option>)}
          </select>
        </label>
      )}
      {!inCheckout && <DesignPreview template={template} values={values} pageIndex={pageIndex} />}
      {template.pages.map((item, index) => item.fields.some(field => !inCheckout || groupFor(field) === openGroup) && (
        <fieldset key={index} disabled={disabled} className="sk-design-editor-fields">
          <legend>Page {index + 1} text</legend>
          {item.fields.filter(field => !inCheckout || groupFor(field) === openGroup).map(field => (
            <label key={field.id}>
              {field.label}
              <input
                value={values[field.id] ?? field.defaultValue}
                required={inCheckout && field.required}
                maxLength={field.maxLength}
                onFocus={() => setPageIndex(index)}
                onBlur={() => { editingField.current = null; }}
                onChange={event => edit(field.id, event.target.value)}
              />
            </label>
          ))}
        </fieldset>
      ))}
      {inCheckout && openGroup && <div className="sk-design-editor-toolbar"><div><button type="button" onClick={() => restore('undo')} disabled={disabled || !history.undo.length}>Undo</button><button type="button" onClick={() => restore('redo')} disabled={disabled || !history.redo.length}>Redo</button></div><button type="button" onClick={() => setOpenGroup(null)}>Done</button></div>}
      {persistDraft && <p className="sk-design-editor-status" role="status">{saveStatus}</p>}
    </section>
  );
}
