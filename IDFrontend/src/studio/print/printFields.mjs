// What each kind of product asks for. Shared by the studio and the staff order screen.
// [key, label, 'long' for several lines, true when it is offered but not placed at first]
const FIELD_SETS = {
  wedding_card: [
    ['brideName', 'Bride name'], ['groomName', 'Groom name'],
    ['brideFamily', "Bride's parents and family"], ['groomFamily', "Groom's parents and family"],
    ['eventDate', 'Wedding date and time'], ['venue', 'Venue'],
    ['message', 'Other wording', 'long'],
    ['opening', 'Opening line', '', true], ['muhurt', 'Muhurt', '', true], ['address', 'Venue address', 'long', true],
    ['functions', 'Other functions with date, time and place', 'long', true], ['invitees', 'Invited by', 'long', true],
    ['rsvp', 'RSVP name and number', '', true], ['hashtag', 'Wedding hashtag', '', true], ['monogram', 'Monogram', '', true],
  ],
  default: [
    ['mainText', 'Main text (name or business)'], ['subText', 'Second line (tagline or service)'],
    ['contact', 'Phone, address or website'], ['message', 'Any other wording', 'long'],
  ],
};

export const fieldSetOf = (kind) => FIELD_SETS[kind] || FIELD_SETS.default;
/** Width / height of a product without a photo, from the size ordered. */
export const sizeOf = (o) => (Number(o?.width) > 0 && Number(o?.height) > 0 ? Math.min(3, Math.max(0.33, o.width / o.height)) : 3 / 4);
/** First letters of both names, for the monogram. A Devanagari letter keeps its vowel sign. */
export function initials(fields) {
  const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('hi', { granularity: 'grapheme' }) : null;
  const first = (s) => { const name = String(s || '').trim().replace(/^(?:चि|सौ|कां|श्री|Mr|Mrs|Ms|Dr|Smt|Shri)\.?\s*/iu, ''); return name ? (seg ? [...seg.segment(name)][0].segment : [...name][0]) : ''; };
  return [first(fields.brideName), first(fields.groomName)].filter(Boolean).join(' & ');
}
