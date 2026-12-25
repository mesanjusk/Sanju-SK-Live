import { initialLayout, initialPages, isMedia, pageOf } from '../../studio/printLayout.mjs';
import { fieldSetOf, sizeOf } from '../../studio/print/printFields.mjs';

/** The steps of the MIS production board, for the Price approval screen. */
export const ALL_STAGES = Object.freeze([
  ['new', 'New'], ['old_design', 'Old design'], ['designing', 'Designing'], ['proof_sent', 'Proof sent'], ['ready_for_print', 'Ready for print'], ['printing', 'Printing'],
  ['post_print', 'Post-print work'], ['fitting', 'Fitting and packing'], ['ready', 'Ready'], ['delivered', 'Delivered'], ['hold', 'On hold'], ['cancelled', 'Cancelled'],
]);
/** The steps of the Website cart orders screen. */
export const STAGES = Object.freeze([
  ['new', 'New'], ['designing', 'Designing'], ['proof_sent', 'Proof sent'], ['printing', 'Printing'],
  ['ready', 'Ready'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled'],
]);
export const stageLabel = (key) => ALL_STAGES.find(([k]) => k === key)?.[1] || 'New';
const LANGUAGES = { en: 'English', hi: 'Hindi', mr: 'Marathi' };

/** The saved print details as the studio opens them; null when the customer designed nothing. */
export function designOf(line) {
  const print = line.print;
  if (!print) return null;
  const count = line.images.length;
  const fieldSet = fieldSetOf(line.kind, true);
  const fields = print.fields || {};
  const layout = initialLayout(print.layout, fieldSet, { font: print.font || '', color: print.color || '#202020', aspect: count ? undefined : sizeOf(line.options) });
  const labelOf = (k) => fieldSet.find(([key]) => key === k)?.[1] || 'Text';
  const placed = new Set(layout.map((b) => b.k));
  const wording = [
    ...layout.filter((b) => !isMedia(b) && fields[b.k]).map((b) => ({ key: b.k, label: labelOf(b.k), text: fields[b.k], font: b.font || '', page: pageOf(b) + 1 })),
    // Wording the customer typed but took off the page still matters to the designer.
    ...Object.keys(fields).filter((k) => fields[k] && !placed.has(k)).map((k) => ({ key: k, label: labelOf(k), text: fields[k], font: '', page: 0 })),
  ];
  return {
    doc: { fields, language: print.language || 'en', pages: initialPages(print, count), layout },
    wording, notes: print.notes || '', language: LANGUAGES[print.language] || 'English',
  };
}

/** Steps after the customer has agreed to a price (platform/cartOrders.js). */
export const PRODUCTION_STAGES = Object.freeze(['ready_for_print', 'printing', 'post_print', 'fitting', 'ready', 'delivered']);
export const isConfirmed = (order) => ['order_confirmed', 'payment_received', 'in_production'].includes(order.journey);

export const wordingText = (design) => design.wording.map((w) => w.text).join('\n\n');

/** "250 pcs · 6 x 3 ft · Both sides" */
export function lineDetails({ options = {}, addons = [] }) {
  return [
    options.qty ? 'Quantity ' + options.qty : '',
    options.width && options.height ? `${options.width} x ${options.height} ${options.sizeUnit || ''}`.trim() : '',
    ...addons,
  ].filter(Boolean).join(' · ');
}

/** Cloudinary original as a file download; other links are left alone. */
export const downloadUrl = (url) => url.replace('/image/upload/', '/image/upload/fl_attachment/');

export function whatsappLink(order) {
  if (!/^\d{10}$/.test(order.customer?.mobile || '')) return '';
  const text = `Hello ${order.customer.name || ''}, this is SK Digital about your order ${order.orderNumber}.`.replace(' ,', ',');
  return `https://wa.me/91${order.customer.mobile}?text=${encodeURIComponent(text)}`;
}
