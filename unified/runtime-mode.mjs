const preview = 'preview';
const embedded = 'embedded';
const fresh = 'fresh';

export function buildMode(environment) {
  const mode = environment.NEXT_PUBLIC_SK_FRESH_START === '1'
    ? fresh
    : environment.NEXT_PUBLIC_SK_STORE_EMBEDDED === '1' ? embedded : preview;
  if (mode !== preview && environment.NEXT_PUBLIC_SK_PREVIEW === '1') {
    throw new Error('The public storefront cannot enable preview mode.');
  }
  return mode;
}

export function validateRuntime(mode, environment) {
  const runtime = environment.SK_STORE_RUNTIME || preview;
  if (![preview, embedded, fresh].includes(mode) || runtime !== mode ||
      (environment.NEXT_PUBLIC_SK_PREVIEW === '1' && mode !== preview) ||
      (environment.NEXT_PUBLIC_SK_STORE_EMBEDDED === '1' && mode === preview) ||
      (environment.NEXT_PUBLIC_SK_FRESH_START === '1' && mode !== fresh)) {
    throw new Error('The built storefront does not match SK_STORE_RUNTIME and the preview flags.');
  }
  if (mode === embedded || (mode === fresh && environment.MONGODB_URI)) {
    const databaseKey = mode === fresh ? 'MONGODB_URI' : 'SK_SHARED_DATABASE_URI';
    const required = [databaseKey, 'JWT_SECRET', 'APP_SECRET', 'AUTH_SECRET'];
    const missing = required.filter(key => !environment[key]?.trim());
    if (missing.length) throw new Error('Set the required embedded environment variables: ' + missing.join(', '));
    if (environment.APP_SECRET.length < 32) {
      throw new Error('APP_SECRET must meet the Calendar signing key requirements.');
    }
  }
  return mode;
}

export const privatePaths = [
  '/einvite-studio', '/calendar/artwork-review',
  '/admin', '/login', '/profile', '/checkout', '/cart', '/personalise', '/track-order', '/upload',
  '/order-status', '/shortlist', '/shared-shortlist', '/quotation/', '/compare',
  '/UploadCategory', '/UploadSubcategory', '/UploadBanner', '/addTitle', '/addPrice',
  '/addInsta', '/addSize', '/addReligion', '/addSEOT', '/addSEOD', '/addSEOK', '/addUser', '/addConfi',
  '/listing', '/list', '/allListing', '/SocialMedia',
  '/api/', '/_sk-store/', '/calendar/admin', '/calendar/c/', '/calendar/api/', '/c/',
  '/invitation-admin', '/wedding-pdf-admin', '/e/', '/dashboard', '/design/', '/manage/', '/invite/',
  '/sign-in', '/sign-up', '/forgot-password', '/reset-password',
];

export const storefrontOrigin = 'https://www.sanjusk.in';
