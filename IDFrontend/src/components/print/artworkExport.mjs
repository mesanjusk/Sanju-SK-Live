const allowedDpi=[72,100,150,300,600,864];
export const maxPixels=32_000_000;
export const artworkUnits=Object.freeze(['in','mm','cm']);
const unitsPerInch=Object.freeze({in:1,mm:25.4,cm:2.54});
export function convertArtworkDimension(value,from,to){
 if(!artworkUnits.includes(from)||!artworkUnits.includes(to))throw Error('Choose inches, millimetres or centimetres.');
 if(typeof value==='string'&&!value.trim())return '';
 const n=Number(value);
 if(!Number.isFinite(n))throw Error('Enter a valid physical dimension.');
 return from===to?n:Number((n/unitsPerInch[from]*unitsPerInch[to]).toPrecision(14));
}
export function artworkGeometry(width,height,dpi,bleed=0,unit='in'){
 const w=convertArtworkDimension(width,unit,'in'),h=convertArtworkDimension(height,unit,'in'),d=Number(dpi),b=Number(bleed);
 if(![w,h,b].every(Number.isFinite)||w<=0||h<=0||w>120||h>120||b<0||b>10||!allowedDpi.includes(d))throw Error('Enter a size up to 120 in (3048 mm / 304.8 cm), supported DPI and 0–10 mm bleed.');
 const widthIn=w+2*b/25.4,heightIn=h+2*b/25.4;
 const px=Math.round(widthIn*d),py=Math.round(heightIn*d);
 if(px<1||py<1)throw Error('Output is smaller than one pixel.');
 return {widthIn,heightIn,px,py,dpi:d,bleed:b,withinLimit:px*py<=maxPixels&&Math.max(px,py)<=16384};
}
export function imagePlacement(iw,ih,w,h,mode){
 if(![iw,ih,w,h].every(n=>Number.isFinite(n)&&n>0))throw Error('Invalid image dimensions.');
 const scale=mode==='fill'?Math.max(w/iw,h/ih):Math.min(w/iw,h/ih);
 return {x:(w-iw*scale)/2,y:(h-ih*scale)/2,w:iw*scale,h:ih*scale,scale};
}
export function sourceDpi(iw,ih,geo,mode){return Math.floor(geo.dpi/imagePlacement(iw,ih,geo.px,geo.py,mode).scale);}
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
export function pngWithDpi(buffer,dpi){
 const bytes=new Uint8Array(buffer),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(bytes.length<33||view.getUint32(0)!==0x89504e47||view.getUint32(4)!==0x0d0a1a0a)throw Error('Invalid PNG.');
 const chunk=new Uint8Array(21),v=new DataView(chunk.buffer);
 v.setUint32(0,9);chunk.set([112,72,89,115],4);
 v.setUint32(8,Math.round(dpi/0.0254));v.setUint32(12,Math.round(dpi/0.0254));chunk[16]=1;
 v.setUint32(17,crc32(chunk.subarray(4,17)));
 const pieces=[bytes.subarray(0,8)];let offset=8,inserted=false,ended=false;
 while(offset+12<=bytes.length){
  const len=view.getUint32(offset),end=offset+12+len;
  if(end>bytes.length)throw Error('Truncated PNG.');
  const type=view.getUint32(offset+4);
  if(type!==0x70485973)pieces.push(bytes.subarray(offset,end));
  if(type===0x49484452&&!inserted){pieces.push(chunk);inserted=true;}
  offset=end;if(type===0x49454e44){ended=true;break;}
 }
 if(!inserted||!ended||offset!==bytes.length)throw Error('Invalid PNG chunks.');
 return new Blob(pieces,{type:'image/png'});
}
const pointRound=x=>Number(x.toFixed(5));
const mmToPt=mm=>mm*72/25.4;
export function artworkPdfGeometry(geo,cropMarks=false){
 const n=pointRound,w=n(geo.widthIn*72),h=n(geo.heightIn*72),bleed=n(mmToPt(geo.bleed));
 // Leave 2 mm clear of the bleed, then 5 mm for each mark and 1 mm to the paper edge.
 const margin=cropMarks?n(mmToPt(8)):0;
 const right=n(w+margin),top=n(h+margin),trim=[n(margin+bleed),n(margin+bleed),n(right-bleed),n(top-bleed)];
 const gap=mmToPt(2),end=mmToPt(7),marks=[];
 if(cropMarks){
  for(const y of [trim[1],trim[3]]){
   marks.push([n(margin-end),y,n(margin-gap),y],[n(right+gap),y,n(right+end),y]);
  }
  for(const x of [trim[0],trim[2]]){
   marks.push([x,n(margin-end),x,n(margin-gap)],[x,n(top+gap),x,n(top+end)]);
  }
 }
 return {w,h,margin,media:[0,0,n(right+margin),n(top+margin)],bleed:[margin,margin,right,top],trim,marks};
}
// A bounded single-page RGB raster PDF; physical page and trim/bleed boxes
// are explicit. This is not PDF/X and does not embed a printer ICC profile.
export function rasterPdf(jpeg,geo,{cropMarks=false}={}){
 const image=new Uint8Array(jpeg);if(image[0]!==255||image[1]!==216)throw Error('Invalid JPEG.');
 const enc=new TextEncoder(),parts=[],offsets=[0];let size=0;
 const push=value=>{const b=typeof value==='string'?enc.encode(value):value;parts.push(b);size+=b.length;};
 const obj=(id,value)=>{offsets[id]=size;push(id+' 0 obj\n');for(const item of value)push(item);push('\nendobj\n');};
 const {w,h,margin,media,bleed,trim,marks}=artworkPdfGeometry(geo,cropMarks);
 push('%PDF-1.4\n');
 obj(1,['<< /Type /Catalog /Pages 2 0 R >>']);
 obj(2,['<< /Type /Pages /Kids [3 0 R] /Count 1 >>']);
 obj(3,['<< /Type /Page /Parent 2 0 R /MediaBox ['+media.join(' ')+'] /BleedBox ['+bleed.join(' ')+'] /TrimBox ['+trim.join(' ')+'] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>']);
 obj(4,['<< /Type /XObject /Subtype /Image /Width '+geo.px+' /Height '+geo.py+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+image.length+' >>\nstream\n',image,'\nendstream']);
 const guides=marks.length?'q\n0 G\n0.25 w\n'+marks.map(([x1,y1,x2,y2])=>x1+' '+y1+' m '+x2+' '+y2+' l').join('\n')+'\nS\nQ\n':'';
 const draw='q\n'+w+' 0 0 '+h+' '+margin+' '+margin+' cm\n/Im0 Do\nQ\n'+guides;
 obj(5,['<< /Length '+enc.encode(draw).length+' >>\nstream\n'+draw+'endstream']);
 const xref=size;push('xref\n0 6\n0000000000 65535 f \n');
 for(let i=1;i<=5;i++)push(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 push('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 return new Blob(parts,{type:'application/pdf'});
}
