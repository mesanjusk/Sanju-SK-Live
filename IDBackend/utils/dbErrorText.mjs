// Turns a database error into one log line that says what really went wrong,
// without leaking connection details. Driver messages can contain connection
// strings or host names, so those are masked before anything is printed.

const HINTS = [
  [/cannot create a new collection/i, 'Atlas collection limit reached: this cluster tier allows 500 collections, so no new web_ collection can be created'],
  [/space quota/i, 'Atlas storage limit reached: the cluster is over its disk space quota'],
  [/not authorized|Unauthorized/i, 'the database account is not allowed to do this'],
];

export function maskSecrets(text) {
  return String(text ?? '')
    .replace(/mongodb(\+srv)?:\/\/[^\s'"]*/gi, 'mongodb://[hidden]')
    .replace(/[^\s/:@'"]+:[^\s/@'"]+@/g, '[hidden]@')
    .replace(/\b[a-z0-9-]+(\.[a-z0-9-]+)*\.mongodb\.net(:\d+)?\b/gi, '[host]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

export function dbErrorText(error) {
  const name = String(error?.name || 'Error');
  const code = typeof error?.code === 'number' ? ' ' + error.code : '';
  const codeName = error?.codeName ? ' (' + error.codeName + ')' : '';
  const message = maskSecrets(error?.errmsg || error?.message || '');
  const hint = HINTS.find(([pattern]) => pattern.test(message) || pattern.test(String(error?.codeName || '')))?.[1];
  return name + code + codeName + (message ? ': ' + message : '') + (hint ? ' -> ' + hint : '');
}
