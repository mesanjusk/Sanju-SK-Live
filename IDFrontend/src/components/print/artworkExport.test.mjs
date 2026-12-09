import test from 'node:test';
import assert from 'node:assert/strict';
import {artworkGeometry,convertArtworkDimension,imagePlacement,sourceDpi,pngWithDpi,rasterPdf} from './artworkExport.mjs';
test('exact requested size and bleed, and large export guard',()=>{
 assert.deepEqual(artworkGeometry(4,6,300),{widthIn:4,heightIn:6,px:1200,py:1800,dpi:300,bleed:0,withinLimit:true});
 assert.equal(artworkGeometry(4,6,300,3).px,1271);
 assert.equal(artworkGeometry(96,48,300).withinLimit,false);
 assert.throws(()=>artworkGeometry(0,6,300));assert.throws(()=>artworkGeometry(4,6,123));
});
test('fit/fill retain aspect and report source resolution',()=>{
 assert.deepEqual(imagePlacement(600,600,1200,1800,'fit'),{x:0,y:300,w:1200,h:1200,scale:2});
 assert.equal(sourceDpi(600,600,artworkGeometry(4,6,300),'fill'),100);
});
test('PNG pHYs is inserted once and stores requested pixels/metre',async()=>{
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8isAAAAASUVORK5CYII=','base64');
 const first=await pngWithDpi(png,300).arrayBuffer();
 const second=Buffer.from(await pngWithDpi(first,864).arrayBuffer());
 assert.equal(second.indexOf('pHYs'),second.lastIndexOf('pHYs'));
 assert.equal(second.readUInt32BE(second.indexOf('pHYs')+4),Math.round(864/.0254));
});
test('PDF sets physical media, bleed and trim and accurate cross references',async()=>{
 const pdf=Buffer.from(await rasterPdf(new Uint8Array([255,216,255,217]),artworkGeometry(4,6,300,3)).arrayBuffer()).toString('latin1');
 assert.match(pdf,/\/MediaBox \[0 0 305\.00787 449\.00787\]/);
 assert.match(pdf,/\/TrimBox \[8\.50394 8\.50394 296\.50393 440\.50393\]/);
 const start=Number(pdf.match(/startxref\n(\d+)/)[1]);assert.equal(pdf.slice(start,start+4),'xref');
});
test('changing display units preserves a 4 × 6 trim, bleed, placement and effective DPI',async()=>{
 const original=artworkGeometry(4,6,300,3);
 const metric=artworkGeometry('101.6','152.4',300,3,'mm');
 const centimetres=artworkGeometry('10.16','15.24',300,3,'cm');
 assert.deepEqual(metric,original);
 assert.deepEqual(centimetres,original);
 for(const mode of ['fit','fill']){
  assert.equal(sourceDpi(600,600,metric,mode),sourceDpi(600,600,original,mode));
  const p=imagePlacement(600,900,metric.px,metric.py,mode);
  assert.ok(Math.abs(p.w/p.h-2/3)<1e-12);
 }
 const sample=new Uint8Array([255,216,255,217]);
 assert.deepEqual(await rasterPdf(sample,metric).arrayBuffer(),await rasterPdf(sample,original).arrayBuffer());
 assert.equal(convertArtworkDimension(101.6,'mm','cm'),10.16);
 assert.equal(convertArtworkDimension(10.16,'cm','in'),4);
 assert.equal(convertArtworkDimension('','in','mm'),'');
});
test('metric A5 produces expected pixel dimensions and PDF trim/bleed boxes',async()=>{
 const metric=artworkGeometry(148,210,300,3,'mm');
 assert.deepEqual([metric.px,metric.py],[1819,2551]);
 const file=rasterPdf(new Uint8Array([255,216,255,217]),metric);
 const pdf=Buffer.from(await file.arrayBuffer()).toString('latin1');
 assert.match(pdf,/\/MediaBox \[0 0 436\.53543 612\.28346\]/);
 assert.match(pdf,/\/BleedBox \[0 0 436\.53543 612\.28346\]/);
 assert.match(pdf,/\/TrimBox \[8\.50394 8\.50394 428\.03149 603\.77952\]/);
 assert.match(pdf,/\/Width 1819 \/Height 2551/);
 assert.deepEqual(artworkGeometry(304.8,15.24,72,0,'cm'),artworkGeometry(120,6,72));
 assert.throws(()=>artworkGeometry(3048.1,150,72,0,'mm'));
 assert.throws(()=>artworkGeometry(148,210,300,3,'pt'));
 assert.throws(()=>artworkGeometry('',210,300,3,'mm'));
});
