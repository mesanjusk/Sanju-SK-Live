import test from 'node:test';import assert from 'node:assert/strict';import {sheetGeometry,slots,planSides,defaults,maxImpositionUnits} from './sheetGeometry.mjs';
const t={width:100,height:60,pages:[{fields:[]},{fields:[]}]};
test('actual-size geometry, quantity and duplex sides are preserved',()=>{const g=sheetGeometry(t,{...defaults,rows:2,cols:3,copies:8,duplex:true});assert.equal(g.capacity,6);assert.equal(g.sheets,2);assert.equal(g.sides,4);assert.equal(slots(g,1).length,2);assert.equal(slots(g,1,true).length,2);assert.equal(planSides(t,g).sides.length,4)});
test('mirrors the correct axis for each duplex flip on landscape',()=>{const g=sheetGeometry(t,{...defaults,copies:1,duplex:true,flip:'short'});assert.equal(slots(g,0,true)[0].x,slots(g,0)[0].x+g.iw+g.gx);const h={...g,flip:'long'};assert.equal(slots(h,0,true)[0].y,slots(h,0)[0].y+h.ih+h.gy)});
test('rejects scaling, impossible crop marks, odd pages and invalid quantities',()=>{assert.throws(()=>sheetGeometry(t,{...defaults,rows:12,cols:12}));assert.throws(()=>sheetGeometry(t,{...defaults,gapX:1}));assert.throws(()=>sheetGeometry({...t,pages:[{fields:[]}]},{...defaults,duplex:true}));assert.throws(()=>sheetGeometry(t,{...defaults,copies:1.5}))});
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

const denseTemplate = {
 width:15,height:15,
 pages:Array.from({length:6},()=>({fields:Array.from({length:7},()=>({}))})),
};

test('batches are capped by artwork workload as well as stock sheets',()=>{
 const g=sheetGeometry(denseTemplate,{...defaults,rows:4,cols:4,copies:16*40+1,duplex:true,crop:false});
 const first=planSides(denseTemplate,g);
 assert.ok(first.sheets<100);
 assert.equal(first.sides.length,first.sheets*2);
 assert.equal(first.previousStart,null);
 let cursor=0;
 const startIndexes=[];
 const setIndexes=[];
 while(cursor!==null){
  const current=planSides(denseTemplate,g,cursor);
  startIndexes.push(cursor);
  const units=current.sides.reduce((sum,side)=>sum+side.slots.length*(6+5*denseTemplate.pages[side.page].fields.length),0);
  assert.ok(units<=maxImpositionUnits);
  assert.ok(current.sheets<=100);
  setIndexes.push(...current.sides.filter(side=>side.page===0).map(side=>side.set));
  const previous=startIndexes.at(-2)??null;
  assert.equal(current.previousStart,previous);
  if(current.nextStart===null){
   assert.equal(current.sides.at(-1).slots.length,1);
   assert.equal(current.sides.at(-1).back,true);
  }
  cursor=current.nextStart;
 }
 assert.deepEqual(setIndexes,Array.from({length:g.sets},(_,i)=>i));
 assert.throws(()=>planSides(denseTemplate,g,1),/valid batch/);
});

test('back navigation returns to the complete previous range after a short final batch',()=>{
 const g=sheetGeometry(t,{...defaults,copies:405,duplex:true});
 const first=planSides(t,g);
 const tail=planSides(t,g,first.nextStart);
 assert.deepEqual([tail.previousStart,tail.sheets,tail.nextStart],[0,2,null]);
 assert.equal(planSides(t,g,tail.previousStart).end,100);
});

test('malformed pages and a single unrenderably dense set fail before a popup is allocated',()=>{
 assert.throws(()=>sheetGeometry({...t,pages:[]},defaults),/printable page layout/);
 assert.throws(()=>sheetGeometry({...t,pages:[{fields:[null]}]},defaults),/printable page layout/);
 const dense=sheetGeometry(denseTemplate,{...defaults,rows:12,cols:12,copies:144,duplex:true,crop:false});
 assert.throws(()=>planSides(denseTemplate,dense),/Reduce rows or columns/);
});

import {webcrypto} from 'node:crypto';
import {createPrintCheckpoint,forgetPrintCheckpoint,printResumeIdentity,readPrintCheckpoint,resolvePrintCheckpoint,sameCheckpointSettings,writePrintCheckpoint} from './printCheckpoint.mjs';

const approvedFixture={
 _id:'aaaaaaaaaaaaaaaaaaaaaaaa',
 proofRevision:51,printArtworkAllowed:true,currentProofApproved:true,approvalSource:'template',
 customer:{name:'PRIVATE-PROBE-NAME'},
 printDesign:{templateSha256:'a'.repeat(64),template:{...t,version:'version-one'},
  values:{f_test:'PRIVATE-PROBE-ARTWORK'}},
};
const checkpointOptions={cryptoApi:webcrypto,now:1_700_000_000_000};
const checkpointSettings={...defaults,copies:405,duplex:true};

test('checkpoint restores the exact former batch in the same tab and stores no order or customer payload',async()=>{
 const record=await createPrintCheckpoint(approvedFixture,checkpointSettings,100,checkpointOptions);
 assert.ok(record);
 const data=new Map(),storage={setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k),removeItem:k=>data.delete(k)};
 assert.equal(writePrintCheckpoint({...record,accidentalPrivateValue:'DO-NOT-SERIALIZE'},storage),true);
 const text=[...data.values()][0];
 assert.doesNotMatch(text,/PRIVATE-|DO-NOT|aaaaaaaaaaaaaaaaaaaaaaaa|version-one|proofRevision|customer|authorization/i);
 const restored=await resolvePrintCheckpoint(structuredClone(approvedFixture),readPrintCheckpoint(storage),checkpointOptions);
 assert.equal(restored.start,100);
 assert.equal(restored.reference,record.fingerprint.slice(0,10).toUpperCase());
 assert.ok(sameCheckpointSettings(restored.settings,checkpointSettings));
 assert.equal(planSides(t,sheetGeometry(t,restored.settings),restored.start).sheets,2);
 forgetPrintCheckpoint(storage);
 assert.equal(readPrintCheckpoint(storage),null);
});

test('checkpoint cannot supply approval, cross orders or survive a different artwork/revision',async()=>{
 const record=await createPrintCheckpoint(approvedFixture,checkpointSettings,100,checkpointOptions);
 for(const current of [
  {...approvedFixture,printArtworkAllowed:false},
  {...approvedFixture,currentProofApproved:false},
  {...approvedFixture,proofRevision:52},
  {...approvedFixture,_id:'bbbbbbbbbbbbbbbbbbbbbbbb'},
  {...approvedFixture,approvalSource:'image'},
  {...approvedFixture,printDesign:{...approvedFixture.printDesign,templateSha256:'b'.repeat(64)}},
  {...approvedFixture,printDesign:{...approvedFixture.printDesign,template:{...t,version:'version-two'}}},
 ]) assert.equal(await resolvePrintCheckpoint(current,record,checkpointOptions),null);
 assert.equal(printResumeIdentity({...approvedFixture,proofRevision:0}),null);
 assert.equal(printResumeIdentity({...approvedFixture,printDesign:{template:approvedFixture.printDesign.template}}),null);
 assert.equal(await createPrintCheckpoint({...approvedFixture,proofRevision:0},checkpointSettings,0,checkpointOptions),null);
});

test('checkpoint expires, rejects altered layout/range, and fails safely when tab storage is blocked',async()=>{
 const record=await createPrintCheckpoint(approvedFixture,checkpointSettings,100,checkpointOptions);
 assert.equal(await resolvePrintCheckpoint(approvedFixture,record,{...checkpointOptions,now:checkpointOptions.now+2*60*60*1000+1}),null);
 assert.equal(await resolvePrintCheckpoint(approvedFixture,{...record,start:99},checkpointOptions),null);
 assert.equal(await resolvePrintCheckpoint(approvedFixture,{...record,settings:{...record.settings,copies:400}},checkpointOptions),null);
 assert.equal(writePrintCheckpoint(record,{setItem(){throw Error('blocked')}}),false);
 assert.equal(readPrintCheckpoint({getItem(){throw Error('blocked')}}),null);
});

import {autoSheetSettings} from './sheetGeometry.mjs';
test('automatic sheet fit preserves geometry and chooses the best valid uniform grid',()=>{
 const settings={...defaults,copies:20};
 const selected=autoSheetSettings(t,settings);
 const g=sheetGeometry(t,selected);
 assert.equal(g.sourceW,100);assert.equal(g.sourceH,60);
 assert.equal(g.copies,20);
 assert.ok(g.capacity>=sheetGeometry(t,settings).capacity);
 for(const rotate of [false,true])for(let rows=1;rows<=12;rows++)for(let cols=1;cols<=12;cols++){
  let candidate;try{candidate=sheetGeometry(t,{...settings,rows,cols,rotate});planSides(t,candidate);}catch{continue;}
  assert.ok(g.capacity>=candidate.capacity);
 }
});

// Run artwork export regressions in the existing commerce test step.
import './artworkExport.test.mjs';
