// What each kind of product asks for. Shared by the studio and the staff order screen.
const FIELD_SETS = {
  wedding_card: [
    ['brideName', 'Bride name'], ['groomName', 'Groom name'],
    ['brideFamily', "Bride's family"], ['groomFamily', "Groom's family"],
    ['eventDate', 'Wedding date and time'], ['venue', 'Venue'],
    ['message', 'Other wording (functions, invitees, RSVP)', 'long'],
  ],
  default: [
    ['mainText', 'Main text (name or business)'], ['subText', 'Second line (tagline or service)'],
    ['contact', 'Phone, address or website'], ['message', 'Any other wording', 'long'],
  ],
};

export const fieldSetOf = (kind) => FIELD_SETS[kind] || FIELD_SETS.default;
/** Width / height of a product without a photo, from the size ordered. */
export const sizeOf = (o) => (Number(o?.width) > 0 && Number(o?.height) > 0 ? Math.min(3, Math.max(0.33, o.width / o.height)) : 3 / 4);
