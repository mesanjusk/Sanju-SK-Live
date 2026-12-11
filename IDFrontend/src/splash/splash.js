// The splash screen is drawn by the server (Next.js page or index.html) so it
// shows instantly. The storefront calls hideSplash() once it is ready to show
// the Pinterest feed, so customers see only the splash, then the storefront.

const MAX_SPLASH_MS = 12000;
let released = false;

export function hideSplash() {
  if (released || typeof document === 'undefined') return;
  released = true;
  const el = document.getElementById('sk-splash');
  if (!el) return;
  el.classList.add('sk-splash-out');
  el.setAttribute('aria-hidden', 'true');
  setTimeout(() => el.remove(), 320);
}

/** Never keep customers on the splash: release it after a maximum wait. */
export function armSplashTimeout() {
  if (typeof window === 'undefined') return;
  setTimeout(hideSplash, MAX_SPLASH_MS);
}
