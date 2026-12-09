import {openCheckedPrint,pageSvg} from './templateRender.mjs';

export function cropMarkSegments(x,y,w,h,clearance,length) {
 const r=x+w,b=y+h,reach=clearance+length;
 // The endpoints track trim coordinates. Marks are separate from the artwork
 // and therefore cannot create, crop away, or claim any image bleed.
 return [
  [x-reach,y,x-clearance,y], [x,y-reach,x,y-clearance],
  [r+clearance,y,r+reach,y], [r,y-reach,r,y-clearance],
  [x-reach,b,x-clearance,b], [x,b+clearance,x,b+reach],
  [r+clearance,b,r+reach,b], [r,b+clearance,r,b+reach],
 ];
}

function marks(slot,g) {
 const d=cropMarkSegments(slot.x,slot.y,g.iw,g.ih,g.markClearance,g.markLength)
  .map(([ax,ay,bx,by])=>'M'+ax+' '+ay+'L'+bx+' '+by).join(' ');
 return '<path d="'+d+'" fill="none" stroke="#000" stroke-width=".15" stroke-linecap="butt"/>';
}

export function sheetSvg(design,g,side,prefix,physical=false) {
 const t=design.template,page=t.pages[side.page];
 const elements=side.slots.map((slot,i)=>{
  const art=pageSvg(t,page,design.values,'nested',prefix+'-'+i,design.styles);
  const transform='translate('+slot.x+' '+slot.y+')'+(g.rotate?' translate('+g.iw+' 0) rotate(90)':'');
  return '<g transform="'+transform+'">'+art+'</g>'+(g.crop?marks(slot,g):'');
 }).join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+g.w+' '+g.h+'" width="'+(physical?g.w+'mm':'100%')+'" height="'+(physical?g.h+'mm':'100%')+'" style="display:block;background:white">'+elements+'</svg>';
}

export function printSheetBatch(design,g,plan,reference) {
 if (!plan.sides.length) return false;
 const settings=g.w+' × '+g.h+' mm sheet · 100% / actual size, no print margins, and no fit-to-page.';
 const duplex=g.duplex?' Match the printer’s '+g.flip+'-edge duplex flip; check one test sheet before production.':' Inspect a test sheet before production.';
 const crop=g.crop?' Crop marks are outside trim; reserved clearance is blank stock, not bleed.':' No crop marks or bleed are generated.';
 return openCheckedPrint({
  title:'SK sheet imposition'+(/^[A-F0-9]{10}$/.test(reference)?' - '+reference:''),paperWidth:g.w,paperHeight:g.h,template:design.template,
  pageIndexes:[...new Set(plan.sides.map(side=>side.page))].sort((a,b)=>a-b),
  sections:plan.sides.map((side,i)=>sheetSvg(design,g,side,'sheet-'+i,true)),
  guidance:settings+duplex+crop,
 });
}
