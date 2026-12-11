import { randomUUID } from 'node:crypto';

export const PHOTO = randomUUID();
export function weddingCard() {
  return {
    unit: 'in', width: 5, height: 7, dpi: 300, bleed: 0.125, safeMargin: 0.25,
    pages: [{
      id: 'front', background: { color: '#fdf7ff', assetUuid: PHOTO },
      layers: [
        { id: 'logo', type: 'image', assetUuid: PHOTO, x: 1, y: 1, w: 1, h: 1, locked: true },
        { id: 'names', type: 'text', text: 'Bride & Groom', x: 0.5, y: 3, w: 4, h: 1, fontFamily: 'Playfair Display', fontSize: 28,
          customer: { editable: true, fields: ['text', 'fontFamily', 'fill', 'fontSize'], fonts: ['Playfair Display', 'Noto Sans Devanagari'], colors: ['#7a1f5c', '#000000'], fontSize: { min: 20, max: 36 }, maxLength: 60, required: true, label: 'Couple names' } },
        { id: 'border', type: 'shape', shape: 'rect', x: 0, y: 0, w: 5, h: 7, fill: '#00000000', stroke: '#c9a227', strokeWidth: 0.05, locked: true },
      ],
    }],
  };
}
