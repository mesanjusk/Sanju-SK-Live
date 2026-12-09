import { useId } from 'react';
import { pageSvg } from './templateRender.mjs';

export default function DesignPreview({ template, values = {}, styles = {}, pageIndex }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!template?.pages) return null;
  return (
    <div style={{ display: 'grid', gap: 12, maxWidth: 760 }}>
      {template.pages.map((page, index) => (pageIndex === undefined || pageIndex === index) && (
        <div key={index}>
          <div style={{ fontSize: 12, color: '#666', marginBottom: 5 }}>
            Page {index + 1} · {template.width} × {template.height} mm
          </div>
          <div
            style={{ aspectRatio: template.width + '/' + template.height, background: '#fff', border: '1px solid #ddd', overflow: 'hidden' }}
            dangerouslySetInnerHTML={{ __html: pageSvg(template, page, values, false, id + '-' + index, styles) }}
          />
        </div>
      ))}
    </div>
  );
}
