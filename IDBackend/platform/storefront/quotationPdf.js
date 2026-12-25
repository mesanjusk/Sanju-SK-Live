// Branded PDF of a saved estimate or quotation. Mukta (OFL) is embedded
// because the standard PDF fonts have neither the rupee sign nor Devanagari.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { formatInr } from './money.js';

const require = createRequire(import.meta.url);
const font = (file) => require.resolve('@expo-google-fonts/mukta/' + file);
// The brand mark is drawn from its own vector shapes, so it stays sharp in print.
const LOGO = readFileSync(fileURLToPath(new URL('./assets/logo.svg', import.meta.url)), 'utf8');
const LOGO_WIDTH = Number(/viewBox="0 0 (\d+)/.exec(LOGO)[1]);
const LOGO_SHAPES = [...LOGO.matchAll(/<path[^>]*?fill="(#[0-9a-f]{6})"[^>]*?\sd="([^"]+)"/gi)].map(([, fill, d]) => ({ fill, d }));
const C = { maroon: '#5e1224', ink: '#2b1a17', soft: '#6d5a52', line: '#dccfb4', gold: '#80591a', paper: '#fbf7ee' };
const date = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** Returns a Promise<Buffer>. `q` is a stored quotation; `shop` has name, address, phone, hours, site. */
export function quotationPdf(q, shop) {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 48, bottom: 48, left: 48, right: 48 }, info: { Title: `${q.status === 'approved' ? 'Quotation' : 'Estimate'} ${q.quotationNumber}`, Author: shop.name } });
  const done = new Promise((resolve, reject) => { const parts = []; doc.on('data', (d) => parts.push(d)); doc.on('end', () => resolve(Buffer.concat(parts))); doc.on('error', reject); });
  doc.registerFont('r', font('400Regular/Mukta_400Regular.ttf')); doc.registerFont('b', font('700Bold/Mukta_700Bold.ttf'));
  const L = 48, R = doc.page.width - 48, W = R - L, final = q.status === 'approved';
  const e = q.estimate;

  doc.save().translate(L, 46).scale(56 / LOGO_WIDTH);
  for (const { fill, d } of LOGO_SHAPES) doc.path(d).fill(fill, 'even-odd');
  doc.restore();
  doc.font('b').fontSize(13).fillColor(C.maroon).text(shop.name, L + 70, 42, { width: 260 });
  doc.font('r').fontSize(9).fillColor(C.soft).text(`${shop.address}\n${shop.phone}   ${shop.site}`, L + 70, doc.y, { width: 280, lineGap: -1 });
  doc.font('b').fontSize(20).fillColor(C.ink).text(final ? 'Quotation' : 'Estimate', R - 190, 42, { width: 190, align: 'right' });
  doc.font('r').fontSize(9.5).fillColor(C.soft).text(`${q.quotationNumber}\n${date(q.createdAt)}`, R - 190, 70, { width: 190, align: 'right', lineGap: -1 });
  let y = 118;
  doc.moveTo(L, y).lineTo(R, y).lineWidth(1.2).strokeColor(C.maroon).stroke();

  // Never let an estimate be mistaken for an agreed price.
  y += 12;
  const notice = final ? `Final price approved by ${shop.name} on ${date(q.approvedAt)}. Valid until ${date(q.validUntil)}.`
    : `This is an estimate made on our website, not a final price. We confirm the final amount on WhatsApp or at the showroom before you order. Valid until ${date(q.validUntil)}.`;
  doc.font('r').fontSize(9.5);
  const nh = doc.heightOfString(notice, { width: W - 24 }) + 14;
  doc.rect(L, y, W, nh).fill(C.paper); doc.fillColor(C.ink).text(notice, L + 12, y + 7, { width: W - 24 });
  y += nh + 14;

  const facts = [['Prepared for', q.contact?.name], ['Mobile', q.contact?.mobile], ['City', q.contact?.city], ['Product', `${q.product.name}${q.product.code ? ` (${q.product.code})` : ''}`],
    ['Quantity', e.qty.toLocaleString('en-IN')], ['Wedding date', q.weddingDate && date(q.weddingDate)]].filter(([, v]) => v);
  doc.fontSize(10);
  facts.forEach(([k, v], i) => {
    const x = L + (i % 2) * (W / 2), yy = y + Math.floor(i / 2) * 30;
    doc.font('r').fontSize(8.5).fillColor(C.soft).text(k, x, yy, { width: W / 2 - 12, lineBreak: false }); doc.font('b').fontSize(10.5).fillColor(C.ink).text(String(v), x, yy + 11, { width: W / 2 - 12, height: 16, ellipsis: true });
  });
  y += Math.ceil(facts.length / 2) * 30 + 14;

  const row = (label, detail, value, { bold, colour } = {}) => {
    if (y > doc.page.height - 130) { doc.addPage(); y = 48; }
    doc.font(bold ? 'b' : 'r').fontSize(bold ? 12 : 10).fillColor(colour || C.ink).text(label, L, y, { width: 230 });
    const h = doc.y - y;
    if (detail) doc.font('r').fontSize(9).fillColor(C.soft).text(detail, L + 240, y + 1, { width: 160 });
    doc.font(bold ? 'b' : 'r').fontSize(bold ? 12 : 10).fillColor(colour || C.ink).text(value, R - 100, y, { width: 100, align: 'right' });
    y += Math.max(h, 16) + 6;
    doc.moveTo(L, y - 2).lineTo(R, y - 2).lineWidth(0.5).strokeColor(C.line).stroke(); y += 4;
  };
  for (const l of e.lines) row(l.label, l.detail, formatInr(l.paise));
  if (e.discount) row(e.discount.label, 'Discount', '− ' + formatInr(e.discount.paise));
  if (e.delivery?.paise != null) row(e.delivery.label, 'Delivery', e.delivery.paise ? formatInr(e.delivery.paise) : 'Free');
  if (e.tax) row(e.tax.label, '', formatInr(e.tax.paise));
  if (final && q.finalPaise !== e.totalPaise) row('Website estimate', '', formatInr(e.totalPaise), { colour: C.soft });
  const total = final ? q.finalPaise : e.totalPaise;
  row(final ? 'Final amount' : 'Estimated total', '', formatInr(total), { bold: true, colour: C.maroon });
  row('Works out to', `per ${e.unit || 'piece'}`, formatInr(Math.round(total / e.qty)), { colour: C.soft });

  y += 6;
  const notes = [!final && e.toQuote?.length ? `Still to be priced by us: ${e.toQuote.join(', ')}.` : '', final ? q.approvalNote : '', !final ? e.taxNote : ''].filter(Boolean);
  doc.font('r').fontSize(9.5).fillColor(C.ink);
  for (const n of notes) { doc.text(n, L, y, { width: W }); y = doc.y + 4; }
  doc.font('r').fontSize(9).fillColor(C.soft).text(`Showroom open ${shop.hours}`, L, doc.page.height - 70, { width: W, align: 'center', lineBreak: false });
  doc.end();
  return done;
}
