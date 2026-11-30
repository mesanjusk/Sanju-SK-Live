// Same SVG geometry is used by checkout, proof and admin print. Text is escaped, no raw markup input.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe=v=>typeof v==='string'&&/^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/[\w./,%~-]+$/.test(v)&&!v.includes('..');
const num=v=>Number.isFinite(Number(v))?Number(v):0;
export function pageSvg(template,page,values={},physical=false,prefix='sk'){
 prefix=String(prefix).replace(/[^a-zA-Z0-9_-]/g,'')||'sk';
 const W=num(template.width),H=num(template.height);
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" width="'+(physical?W+'mm':'100%')+'" height="'+(physical?H+'mm':'100%')+'" style="display:block;overflow:hidden" role="img"><rect width="'+W+'" height="'+H+'" fill="'+esc(page.color)+'"/>'+
 (safe(page.background)?'<image href="'+esc(page.background)+'" x="0" y="0" width="'+W+'" height="'+H+'" preserveAspectRatio="xMidYMid meet"/>':'')+
 page.fields.map((f,i)=>{const x=num(f.x),y=num(f.y),w=num(f.w),h=num(f.h),size=num(f.fontSize),anchor=f.align==='left'?'start':f.align==='right'?'end':'middle',tx=f.align==='left'?x:f.align==='right'?x+w:x+w/2;
 const value=String(values[f.id]??f.defaultValue??'');const approx=Array.from(value).length*size*.66;const fontSize=Math.min(size,approx>w&&approx>0?size*w/approx:size);
 return '<defs><clipPath id="'+prefix+'-field-'+i+'"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"/></clipPath></defs><text clip-path="url(#'+prefix+'-field-'+i+')" x="'+tx+'" y="'+(y+h/2)+'" dominant-baseline="central" text-anchor="'+anchor+'" font-family="'+(f.font==='serif'?'Georgia, Noto Serif Devanagari, serif':'Arial, Noto Sans Devanagari, sans-serif')+'" font-size="'+fontSize+'" fill="'+esc(f.color)+'">'+esc(value)+'</text>';
 }).join('')+'</svg>';
}
export function printDesign(design){if(!design?.template?.pages?.length)return false;const w=window.open('','_blank');if(!w)return false;w.opener=null;const t=design.template;
 w.document.open();w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>SK personalised artwork</title><style>@page{size:'+num(t.width)+'mm '+num(t.height)+'mm;margin:0}body{margin:0}section{width:'+num(t.width)+'mm;height:'+num(t.height)+'mm;break-after:page;overflow:hidden}section:last-child{break-after:auto}button{margin:10px}@media print{button,p{display:none}}</style></head><body><button id="print" disabled>Print / Save PDF</button><p id="status">Checking artwork assets…</p>'+t.pages.map((p,i)=>'<section>'+pageSvg(t,p,design.values,true,'print-'+i)+'</section>').join('')+'</body></html>');w.document.close();
 const images=t.pages.filter(p=>p.background).map(p=>new Promise((resolve,reject)=>{const img=new w.Image();img.onload=()=>resolve();img.onerror=reject;img.src=p.background}));
 Promise.all([...images,w.document.fonts.ready]).then(()=>{const button=w.document.getElementById('print');button.disabled=false;w.document.getElementById('status').textContent='Check physical size, source resolution and font appearance; print at 100% scale with margins off.';button.onclick=()=>w.print()}).catch(()=>{w.document.getElementById('status').textContent='Artwork image unavailable. Printing blocked.'});return true;
}
