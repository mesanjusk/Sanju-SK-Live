import test from 'node:test';import assert from 'node:assert/strict';import {sheetGeometry,slots,planSides,defaults} from './sheetGeometry.mjs';
const t={width:100,height:60,pages:[{},{}]};
test('actual-size geometry, quantity and duplex sides are preserved',()=>{const g=sheetGeometry(t,{...defaults,rows:2,cols:3,copies:8,duplex:true});assert.equal(g.capacity,6);assert.equal(g.sheets,2);assert.equal(g.sides,4);assert.equal(slots(g,1).length,2);assert.equal(slots(g,1,true).length,2);assert.equal(planSides(t,g).sides.length,4)});
test('mirrors the correct axis for each duplex flip on landscape',()=>{const g=sheetGeometry(t,{...defaults,copies:1,duplex:true,flip:'short'});assert.equal(slots(g,0,true)[0].x,slots(g,0)[0].x+g.iw+g.gx);const h={...g,flip:'long'};assert.equal(slots(h,0,true)[0].y,slots(h,0)[0].y+h.ih+h.gy)});
test('rejects scaling, impossible crop marks, odd pages and invalid quantities',()=>{assert.throws(()=>sheetGeometry(t,{...defaults,rows:12,cols:12}));assert.throws(()=>sheetGeometry(t,{...defaults,gapX:1}));assert.throws(()=>sheetGeometry({...t,pages:[{}]},{...defaults,duplex:true}));assert.throws(()=>sheetGeometry(t,{...defaults,copies:1.5}))});
test('limits print batches without losing last partial sheet',()=>{const g=sheetGeometry(t,{...defaults,copies:405,duplex:true});const first=planSides(t,g,0,100);const second=planSides(t,g,first.end,100);assert.equal(first.end,100);assert.equal(second.end,102);assert.equal(second.sides.at(-1).slots.length,1)});

import {cropMarkSegments,sheetSvg} from './sheetRender.mjs';

test('crop marks leave the requested clearance beyond trim, on both mirrored duplex sides',()=>{
 const g=sheetGeometry(t,{...defaults,rows:2,cols:2,copies:3,markClearance:3,gapX:9,gapY:9,duplex:true,rotate:true});
 const {sides}=planSides(t,g);
 assert.equal(g.iw,60);
 assert.equal(g.ih,100);
 for(const side of sides) for(const slot of side.slots) {
  const {x,y}=slot;
  const right=x+g.iw,bottom=y+g.ih;
  const marks=cropMarkSegments(x,y,g.iw,g.ih,g.markClearance,g.markLength);
  assert.equal(marks.length,8);
  for(const [a,b,c,d] of marks) {
   const points=[[a,b],[c,d]];
   assert.ok(points.every(([u,v])=>u>=.25&&u<=g.w-.25&&v>=.25&&v<=g.h-.25));
   assert.ok(points.every(([u,v])=>u<=x-3||u>=right+3||v<=y-3||v>=bottom+3));
  }
 }
});

test('mark clearance cannot create bleed or force artwork to fit',()=>{
 const exact={...defaults,paper:'custom',orientation:'landscape',customW:203,customH:62,margin:0,rows:1,cols:2,gapX:3};
 assert.throws(()=>sheetGeometry(t,exact),/Crop marks need/);
 const g=sheetGeometry(t,{...exact,crop:false});
 assert.equal(g.sourceW,100);
 assert.equal(g.sourceH,60);
 assert.equal(g.w,203);
 const marked=sheetGeometry(t,{...defaults,rows:1,cols:2,markClearance:3,gapX:9});
 assert.throws(()=>sheetGeometry(t,{...defaults,rows:1,cols:2,markClearance:3,gapX:8.99}),/9 mm in each gap/);
 const design={template:{...t,pages:[{color:'#ffffff',fields:[]},{color:'#ffffff',fields:[]}]}};
 const svg=sheetSvg(design,marked,planSides(design.template,marked).sides[0],'test',true);
 assert.match(svg,/width="457.2mm" height="304.8mm"/);
 assert.match(svg,/viewBox="0 0 100 60" width="100" height="60"/);
 assert.match(svg,/stroke-width=".15"/);
});
