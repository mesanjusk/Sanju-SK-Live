const PUBLIC_FIELDS = ['_id', 'name', 'email', 'phone', 'whatsappNumber', 'address', 'fb', 'insta',
  'twitter', 'linkedIn', 'youtube', 'logo', 'createdAt'];
export const SECRET_FIELDS = ['metaAccessToken', 'metaWebhookToken', 'metaAppSecret'];

const pick = (source, fields) => Object.fromEntries(fields.filter(key => source[key] !== undefined).map(key => [key, source[key]]));
const plain = confi => (typeof confi?.toObject === 'function' ? confi.toObject() : confi) || {};

/** What any visitor may read. New model fields stay private until listed here. */
export const publicSettings = confi => pick(plain(confi), PUBLIC_FIELDS);

/** For the Settings screen: says which secrets are saved, never what they are. */
export function adminSettings(confi) {
  const source = plain(confi);
  return {
    ...pick(source, [...PUBLIC_FIELDS, 'metaPhoneNumberId', 'metaDisplayPhone', 'googleDriveConnected']),
    savedSecrets: Object.fromEntries(SECRET_FIELDS.map(key => [key, Boolean(source[key])])),
  };
}

/** Secrets typed into the form; a blank box keeps the saved value. */
export const submittedSecrets = body => Object.fromEntries(SECRET_FIELDS
  .filter(key => typeof body?.[key] === 'string' && body[key].trim())
  .map(key => [key, body[key].trim()]));
