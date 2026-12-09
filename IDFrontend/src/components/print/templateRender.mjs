import { fieldCustomerStyle } from "./customerTextStyle.mjs";
import { inspectPrintBackground } from "./printPreflight.mjs";

// Same SVG geometry is used by checkout, proof and admin print. Text is escaped, no raw markup input.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe=v=>typeof v==='string'&&/^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/[\w./,%~-]+$/.test(v)&&!v.includes('..');
const num=v=>Number.isFinite(Number(v))?Number(v):0;
export function pageSvg(template,page,values={},physical=false,prefix='sk',styles={}){
 prefix=String(prefix).replace(/[^a-zA-Z0-9_-]/g,'')||'sk';
 const W=num(template.width),H=num(template.height);
 const measure=n=>physical==='nested'?n:physical?n+'mm':'100%';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" width="'+measure(W)+'" height="'+measure(H)+'" style="display:block;overflow:hidden" role="img"><rect width="'+W+'" height="'+H+'" fill="'+esc(page.color)+'"/>'+
 (safe(page.background)?'<image href="'+esc(page.background)+'" x="0" y="0" width="'+W+'" height="'+H+'" preserveAspectRatio="xMidYMid meet"/>':'')+
 page.fields.map((f,i)=>{const x=num(f.x),y=num(f.y),w=num(f.w),h=num(f.h),size=num(f.fontSize),anchor=f.align==='left'?'start':f.align==='right'?'end':'middle',tx=f.align==='left'?x:f.align==='right'?x+w:x+w/2;
 const fieldStyle=fieldCustomerStyle(f,styles?.[f.id]);
 const appearance=(fieldStyle.bold?' font-weight="bold"':'')+(fieldStyle.italic?' font-style="italic"':'');
 const value=String(values[f.id]??f.defaultValue??'');const approx=Array.from(value).length*size*((fieldStyle.bold||fieldStyle.italic) ? .72 : .66);const fontSize=Math.min(size,approx>w&&approx>0?size*w/approx:size);
 return '<defs><clipPath id="'+prefix+'-field-'+i+'"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"/></clipPath></defs><text clip-path="url(#'+prefix+'-field-'+i+')" x="'+tx+'" y="'+(y+h/2)+'" dominant-baseline="central" text-anchor="'+anchor+'" font-family="'+(f.font==='serif'?'Georgia, Noto Serif Devanagari, serif':'Arial, Noto Sans Devanagari, sans-serif')+'" font-size="'+fontSize+'" fill="'+esc(fieldStyle.color??f.color)+'"'+appearance+'>'+esc(value)+'</text>';
 }).join('')+'</svg>';
}

const PREFLIGHT_TIMEOUT_MS = 12000;

function loadRaster(win, src) {
 return new Promise((resolve, reject) => {
  const image = new win.Image();
  function finish(result, failed) {
   clearTimeout(timer);
   image.onload = image.onerror = null;
   if (failed) reject(new Error('Artwork image unavailable.'));
   else resolve(result);
  }
  const timer = setTimeout(() => finish(null, true), PREFLIGHT_TIMEOUT_MS);
  image.onload = () => finish({ widthPx: image.naturalWidth, heightPx: image.naturalHeight }, false);
  image.onerror = () => finish(null, true);
  image.src = src;
 });
}

function checkFonts(doc) {
 if (!doc.fonts?.ready) return Promise.resolve();
 return new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Fonts did not finish loading.')), PREFLIGHT_TIMEOUT_MS);
  Promise.resolve(doc.fonts.ready).then(
   () => { clearTimeout(timer); resolve(); },
   error => { clearTimeout(timer); reject(error); },
  );
 });
}

// Shared between single-artwork and sheet-imposition print windows. DPI is
// measured at trim size, regardless of the surrounding physical paper.
export function openCheckedPrint({ title, paperWidth, paperHeight, template, pageIndexes, sections, guidance }) {
 const w = window.open('', '_blank');
 if (!w) return false;
 w.opener = null;
 const widthMm = num(template.width), heightMm = num(template.height);
 const doc = w.document;
 doc.open();
 doc.write('<!doctype html><html><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>@page{size:'+num(paperWidth)+'mm '+num(paperHeight)+'mm;margin:0}body{margin:0}section{width:'+num(paperWidth)+'mm;height:'+num(paperHeight)+'mm;break-after:page;overflow:hidden}section:last-child{break-after:auto}aside{max-width:50rem;padding:12px;font:15px system-ui}#preflight-blocked{display:none}@media print{aside{display:none}body:not(.print-ready) section{display:none}body:not(.print-ready) #preflight-blocked{display:block}}</style></head><body><aside aria-label="Print preflight"><button id="print" disabled>Print / Save PDF</button><p id="status" role="status">Checking artwork assets…</p><ul id="background-checks"></ul><p>'+esc(guidance)+' DPI does not verify sharpness or whether a source was upscaled before upload.</p></aside><p id="preflight-blocked">Print preflight has not passed. Return to the preview and check the artwork.</p>'+sections.map(section=>'<section>'+section+'</section>').join('')+'</body></html>');
 doc.close();

 const status = doc.getElementById('status');
 const button = doc.getElementById('print');
 const list = doc.getElementById('background-checks');
 const loads = new Map();
 const checks = pageIndexes.map(async index => {
  const url = template.pages[index].background;
  if (!url || !safe(url)) return inspectPrintBackground({ widthMm, heightMm, url });
  if (!loads.has(url)) loads.set(url, loadRaster(w, url).catch(() => ({})));
  return inspectPrintBackground({ widthMm, heightMm, url, ...await loads.get(url) });
 });

 const fonts = checkFonts(doc).then(() => true, () => false);
 Promise.all([Promise.all(checks), fonts]).then(([results, fontsReady]) => {
  results.forEach((check, i) => {
   const row = doc.createElement('li');
   const label = check.kind === 'blocked' ? 'Blocked. ' : check.kind === 'warning' ? 'Review. ' : '';
   row.textContent = 'Page '+(pageIndexes[i]+1)+' · '+label+check.detail;
   list.append(row);
  });
  if (results.some(check => check.kind === 'blocked')) {
   status.textContent = 'Printing blocked. Fix the page issues below and reopen this preview.';
   return;
  }
  if (!fontsReady) {
   status.textContent = 'Printing blocked. Fonts did not finish loading; reopen this preview to retry.';
   return;
  }
  doc.body.classList.add('print-ready');
  button.disabled = false;
  status.textContent = widthMm+' × '+heightMm+' mm trim · '+(results.some(check => check.kind === 'warning')
   ? 'Review the artwork warnings before printing.' : 'Review the proof before printing.');
  button.onclick = () => w.print();
 });
 return true;
}

export function printDesign(design) {
 const t = design?.template;
 if (!t?.pages?.length) return false;
 return openCheckedPrint({
  title: 'SK personalised artwork', paperWidth: t.width, paperHeight: t.height, template: t,
  pageIndexes: t.pages.map((_, i) => i),
  sections: t.pages.map((page, i) => pageSvg(t, page, design.values, true, 'print-'+i, design.styles)),
  guidance: 'This browser export uses the trim size only and adds no bleed, crop marks or imposition. Review fonts and artwork before printing at 100% scale with margins off.',
 });
}
