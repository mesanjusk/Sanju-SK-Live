// Server-rendered splash (also mirrored in IDFrontend/index.html for the SPA).
export const SPLASH_CSS = `
#sk-splash{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#fbf7ee;color:#2b1a17;font-family:Inter,"Segoe UI",Roboto,system-ui,sans-serif;transition:opacity .3s ease,visibility .3s ease}
#sk-splash.sk-splash-out{opacity:0;visibility:hidden;pointer-events:none}
#sk-splash img{width:112px;height:auto;animation:sk-splash-pop .5s ease-out both}
#sk-splash .sk-splash-name{margin:0;font-size:20px;font-weight:800;letter-spacing:-.01em}
#sk-splash .sk-splash-tag{margin:-8px 0 0;font-size:13px;color:#6a574f}
#sk-splash .sk-splash-bar{position:relative;width:132px;height:3px;margin-top:8px;overflow:hidden;border-radius:3px;background:#e4d8c0}
#sk-splash .sk-splash-bar::after{content:"";position:absolute;inset:0;width:40%;border-radius:3px;background:#5e1224;animation:sk-splash-run 1.1s ease-in-out infinite}
@keyframes sk-splash-run{0%{transform:translateX(-100%)}100%{transform:translateX(250%)}}
@keyframes sk-splash-pop{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){#sk-splash img,#sk-splash .sk-splash-bar::after{animation:none}#sk-splash{transition:none}}
`;

export default function Splash() {
  return (
    <div id="sk-splash" role="status" aria-live="polite" aria-label="Loading SANJU SK Digital">
      <style dangerouslySetInnerHTML={{ __html: SPLASH_CSS }} />
      <img src="/images/sk-digital-final.svg" alt="" width="112" height="81" />
      <p className="sk-splash-name">SANJU SK Digital</p>
      <p className="sk-splash-tag">Mahi Creation, Gondia</p>
      <div className="sk-splash-bar" aria-hidden="true" />
    </div>
  );
}
