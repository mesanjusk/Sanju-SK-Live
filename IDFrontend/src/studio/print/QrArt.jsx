import qrcode from 'qrcode-generator';
import { memo, useMemo } from 'react';

/** Link behind a location QR: https only, so guests are never sent to an unsafe page. */
export const qrLink = (value) => { const s = String(value || '').trim(); return /^https:\/\/[^\s"'<>]{4,290}$/.test(s) ? s : ''; };

/** Black on white with its quiet border, whatever the design's colours: scanners need that. */
export const QrArt = memo(function QrArt({ url }) {
  const path = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(url); qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { d, size: n + 8 };
  }, [url]);
  return <svg viewBox={`0 0 ${path.size} ${path.size}`} shapeRendering="crispEdges" role="img" aria-label="Location QR code"><rect width="100%" height="100%" fill="#fff" /><path d={path.d} fill="#000" /></svg>;
});
