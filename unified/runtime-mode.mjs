const preview = 'preview';
const embedded = 'embedded';

export function buildMode(environment) {
  if (environment.NEXT_PUBLIC_SK_STORE_EMBEDDED !== '1') return preview;
  if (environment.NEXT_PUBLIC_SK_PREVIEW === '1') {
    throw new Error('The embedded storefront build cannot enable preview mode.');
  }
  return embedded;
}

export function validateRuntime(mode, environment) {
  const runtime = environment.SK_STORE_RUNTIME || preview;
  if (![preview, embedded].includes(mode) || runtime !== mode ||
      (environment.NEXT_PUBLIC_SK_PREVIEW === '1' && mode === embedded) ||
      (environment.NEXT_PUBLIC_SK_STORE_EMBEDDED === '1' && mode === preview)) {
    throw new Error('The built storefront does not match SK_STORE_RUNTIME and the preview flags.');
  }
  if (mode === embedded) {
    const required = ['SK_SHARED_DATABASE_URI', 'JWT_SECRET', 'APP_SECRET', 'AUTH_SECRET'];
    const missing = required.filter(key => !environment[key]?.trim());
    if (missing.length) throw new Error('Set the required embedded environment variables: ' + missing.join(', '));
    if (environment.APP_SECRET.length < 32) {
      throw new Error('APP_SECRET must meet the Calendar signing key requirements.');
    }
  }
  return mode;
}

export const privatePaths = [
  '/admin', '/login', '/profile', '/checkout', '/track-order', '/upload',
  '/UploadCategory', '/UploadSubcategory', '/UploadBanner', '/addTitle', '/addPrice',
  '/addInsta', '/addSize', '/addReligion', '/addSEOT', '/addSEOD', '/addSEOK', '/addUser', '/addConfi',
  '/listing', '/list', '/allListing', '/SocialMedia',
  '/api/', '/_sk-store/', '/calendar/admin', '/calendar/c/', '/calendar/api/', '/c/',
  '/invitation-admin', '/dashboard', '/design/', '/manage/', '/invite/',
  '/sign-in', '/sign-up', '/forgot-password', '/reset-password',
];

export const storefrontOrigin = 'https://www.sanjusk.in';
