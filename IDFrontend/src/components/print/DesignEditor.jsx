import { useRef, useState } from 'react';
import DesignPreview from './DesignPreview';
import { saveDesignDraft } from './designDraft.mjs';
import './designEditor.css';

export default function DesignEditor({ productId, template, values, onChange, inCheckout = false, disabled = false, persistDraft = true }) {
  const [pageIndex, setPageIndex] = useState(0);
  const [history, setHistory] = useState({ undo: [], redo: [] });
  const [saveStatus, setSaveStatus] = useState('Drafts are saved in this browser.');
  const editingField = useRef(null);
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
      <header className="sk-design-editor-toolbar">
        <h2>Personalise your design</h2>
        <div>
          <button type="button" onClick={() => restore('undo')} disabled={disabled || !history.undo.length}>Undo</button>
          <button type="button" onClick={() => restore('redo')} disabled={disabled || !history.redo.length}>Redo</button>
        </div>
      </header>
      {template.pages.length > 1 && (
        <label className="sk-design-editor-page">
          Preview page
          <select value={pageIndex} onChange={event => setPageIndex(Number(event.target.value))}>
            {template.pages.map((_, index) => <option key={index} value={index}>Page {index + 1}</option>)}
          </select>
        </label>
      )}
      <DesignPreview template={template} values={values} pageIndex={pageIndex} />
      {template.pages.map((item, index) => item.fields.length > 0 && (
        <fieldset key={index} disabled={disabled} className="sk-design-editor-fields">
          <legend>Page {index + 1} text</legend>
          {item.fields.map(field => (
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
      {persistDraft && <p className="sk-design-editor-status" role="status">{saveStatus}</p>}
    </section>
  );
}
