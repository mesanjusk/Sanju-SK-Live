import test from 'node:test';import assert from 'node:assert/strict';import {normalizeTemplate,snapshotTemplate} from '../utils/printTemplate.js';
const raw={width:100,height:60,enabled:true,pages:[{color:'#ffffff',background:'',fields:[{id:'f_name',label:'Name',x:5,y:5,w:90,h:10,fontSize:5,align:'center',font:'sans',color:'#222222',maxLength:30,defaultValue:'Sample',required:true}]}]};
test('snapshot retains version, rejects missing required values and stale templates',()=>{const t=normalizeTemplate(raw);assert.equal(snapshotTemplate(t,{version:t.version,values:{f_name:'Riya'}}).values.f_name,'Riya');assert.throws(()=>snapshotTemplate(t,{version:'old',values:{}}));assert.throws(()=>snapshotTemplate(t,{version:t.version,values:{f_name:''}}));assert.throws(()=>snapshotTemplate(t,{version:t.version,values:{unexpected:'x'}}))});
test('reject arbitrary image URLs, geometry outside physical artwork and duplicate fields',()=>{assert.throws(()=>normalizeTemplate({...raw,pages:[{...raw.pages[0],background:'https://example.org/a.png'}]}));const t=structuredClone(raw);t.pages[0].fields[0].x=99;assert.throws(()=>normalizeTemplate(t));t.pages[0].fields[0].x=5;t.pages[0].fields.push(t.pages[0].fields[0]);assert.throws(()=>normalizeTemplate(t));});

import {templateHash} from '../utils/printTemplate.js';
import {getPrintRevision,isDesignUuid,listPrintRevisions,publishedPrintTemplate,PrintRevisionConflict,PrintRevisionPreconditionRequired,savePrintRevision,StalePrintTemplate} from '../utils/printTemplateRevisions.js';

const productId='aaaaaaaaaaaaaaaaaaaaaaaa';
const now=new Date('2026-12-09T03:00:00Z');

test('order snapshots are detached and hash only the canonical template',()=>{
 const t=normalizeTemplate(raw);
 const a=snapshotTemplate(t,{version:t.version,values:{f_name:'Riya'}});
 const b=snapshotTemplate(t,{version:t.version,values:{f_name:'Asha'}});
 assert.equal(a.templateSha256,b.templateSha256);
 assert.equal(a.templateSha256,templateHash(Object.fromEntries(Object.entries(t).reverse())));
 t.pages[0].fields[0].label='Changed only in the editor';
 assert.equal(a.template.pages[0].fields[0].label,'Name');
 assert.notEqual(a.templateSha256,templateHash(t));
});

function stores({current,existing=[],failPointer=false,retryAfterConcurrent=null}={}) {
 let active=current&&structuredClone(current);
 const records=new Map(existing.map(r=>[r._id,structuredClone(r)]));
 let latestOptions,ended=false;
 const session={
  async withTransaction(run,options){
   latestOptions=options;
   const before=structuredClone(active), prior=structuredClone(records);
   try{await run()}catch(e){
    active=before;records.clear();for(const row of prior)records.set(...row);
    if (retryAfterConcurrent && e.hasErrorLabel?.('TransientTransactionError')) {
     active={_id:productId,template:structuredClone(retryAfterConcurrent),updatedAt:now};
     const version=retryAfterConcurrent.version;
     const _id=productId+':'+version;
     records.set(_id,{_id,version,template:structuredClone(retryAfterConcurrent),templateSha256:templateHash(retryAfterConcurrent)});
     return run();
    }
    throw e;
   }
  },
  async endSession(){ended=true;},
 };
 return {
  client:{startSession:()=>session},
  templates:{
   async findOne(filter,options){assert.equal(filter._id,productId);assert.equal(options.session,session);return structuredClone(active);},
   async updateOne(filter,change,options){
    assert.equal(filter._id,productId);assert.equal(options.session,session);assert.equal(options.upsert,true);
    if(failPointer)throw new Error('pointer write unavailable');
    if(retryAfterConcurrent&&!active)throw Object.assign(new Error('write conflict'),{hasErrorLabel:s=>s==='TransientTransactionError'});
    active={_id:filter._id,...structuredClone(change.$set)};
   },
  },
  revisions:{
   async updateOne(filter,change,options){
    assert.equal(options.session,session);assert.equal(options.upsert,true);
    const existing=records.get(filter._id);
    if(existing&&existing.templateSha256!==filter.templateSha256)throw Object.assign(new Error(),{code:11000});
    if(!existing)records.set(filter._id,{...filter,...structuredClone(change.$setOnInsert)});
   },
   async findOne(filter,options){
    assert.equal(options.projection.template,1);
    const row=records.get(filter._id);return row&&structuredClone(row);
   },
   find(filter,options){
    assert.equal(Object.hasOwn(options.projection,'template'),false);
    const r=filter._id;
    const found=[...records.entries()].filter(([id])=>(r.$gt?id>r.$gt:id>=r.$gte)&&id<r.$lt).sort(([a],[b])=>a<b?-1:1);
    return { sort(order){assert.deepEqual(order,{_id:1});return this;},limit(size){assert.equal(size,26);return this;},
     async toArray(){return found.slice(0,26).map(([,row])=>({version:row.version}));} };
   },
  },
  get recorded(){return structuredClone([...records.values()]);},
  get current(){return structuredClone(active);},
  get sessionEnded(){return ended;},
  get options(){return latestOptions;},
 };
}

test('saving captures the original once and never changes it as later versions publish',async()=>{
 const original=normalizeTemplate(raw), initialDate=new Date('2026-12-08T11:00:00Z');
 const state=stores({current:{_id:productId,template:original,updatedAt:initialDate}});
 const next=normalizeTemplate({...raw,enabled:false});
 await savePrintRevision({...state,productId,next,expectedVersion:original.version,actorId:'editor-id',now});
 assert.equal(state.current.template.version,next.version);
 assert.equal(state.recorded.length,2);
 assert.equal(state.sessionEnded,true);
 assert.deepEqual(state.options.writeConcern,{w:'majority'});
 const initial=state.recorded.find(r=>r.version===original.version);
 assert.deepEqual(initial.template,original);
 assert.equal(initial.origin,'legacy-capture');
 assert.deepEqual(initial.recordedAt,initialDate);
 const draft=state.recorded.find(r=>r.version===next.version);
 assert.equal(draft.published,false);
 assert.equal(draft.actorId,'editor-id');
 const later=normalizeTemplate(raw);
 await savePrintRevision({...state,productId,next:later,expectedVersion:next.version,actorId:'second-editor',now});
 assert.deepEqual(state.recorded.find(r=>r.version===next.version),draft);
 assert.equal(state.recorded.length,3);
 assert.deepEqual((await getPrintRevision({...state,productId,version:original.version})).template,original);
});

test('stale edits and failed pointer updates never publish or append a partial revision',async()=>{
 const original=normalizeTemplate(raw),next=normalizeTemplate(raw);
 for(const [expectedVersion,failPointer,error] of [[normalizeTemplate(raw).version,false,StalePrintTemplate],[original.version,true,/pointer write/]]){
  const state=stores({current:{_id:productId,template:original},failPointer});
  await assert.rejects(savePrintRevision({...state,productId,next,expectedVersion,now}),error);
  assert.equal(state.current.template.version,original.version);
  assert.equal(Object.hasOwn(state.current,'designUuid'),false);
  assert.deepEqual(state.recorded,[]);
  assert.equal(state.sessionEnded,true);
 }
});

test('existing conflicting historical content fails closed, and history pages use product-scoped bounds',async()=>{
 const original=normalizeTemplate(raw),next=normalizeTemplate(raw);
 const state=stores({current:{_id:productId,template:original},existing:[{_id:productId+':'+original.version,templateSha256:'different'}]});
 await assert.rejects(savePrintRevision({...state,productId,next,expectedVersion:original.version,now}),PrintRevisionConflict);
 assert.equal(state.current.template.version,original.version);
 assert.equal(state.recorded.length,1);

 const records=Array.from({length:26},(_,i)=>{const version='v'+String(i).padStart(2,'0');return {_id:productId+':'+version,version};});
 records.unshift({_id:'aaaaaaaaaaaaaaaaaaaaaaab:v00',version:'v00'});
 const list=stores({existing:records});
 const first=await listPrintRevisions({...list,productId});
 assert.equal(first.items.length,25);
 assert.equal(first.nextCursor,'v24');
 assert.deepEqual(await listPrintRevisions({...list,productId,after:first.nextCursor}),{items:[{version:'v25'}],nextCursor:null});
 await assert.rejects(listPrintRevisions({...list,productId,after:':'}),/Invalid revision cursor/);
});


test('first save requires observed absence; a transaction retry cannot overwrite a competing first save',async()=>{
 const next=normalizeTemplate(raw),winner=normalizeTemplate(raw);
 const noPrecondition=stores();
 await assert.rejects(savePrintRevision({...noPrecondition,productId,next,now}),PrintRevisionPreconditionRequired);
 assert.deepEqual(noPrecondition.recorded,[]);
 const fresh=stores();
 await savePrintRevision({...fresh,productId,next,expectedVersion:null,now});
 assert.equal(fresh.current.template.version,next.version);
 assert.equal(fresh.recorded.length,1);
 const raced=stores({retryAfterConcurrent:winner});
 await assert.rejects(savePrintRevision({...raced,productId,next,expectedVersion:null,now}),StalePrintTemplate);
 assert.equal(raced.current.template.version,winner.version);
 assert.deepEqual(raced.recorded.map(r=>r.version),[winner.version]);
 assert.equal(raced.sessionEnded,true);
});

test('malformed legacy versions are diagnosed without editing or replacing existing artwork',async()=>{
 for (const version of [undefined,'bad/version']) {
  const template={...normalizeTemplate(raw),version};
  const state=stores({current:{_id:productId,template}});
  await assert.rejects(savePrintRevision({...state,productId,next:normalizeTemplate(raw),expectedVersion:null,now}),
   error=>error instanceof PrintRevisionConflict&&/no valid version/.test(error.message));
  assert.deepEqual(state.current.template,template);
  assert.deepEqual(state.recorded,[]);
 }
});

test('server assigns one workspace design UUID across new immutable revisions; hashes and public DTO are unchanged',async()=>{
 const userSupplied='00000000-0000-4000-8000-000000000001';
 const prior=normalizeTemplate(raw);
 const priorRecord={_id:productId+':'+prior.version,template:prior,templateSha256:templateHash(prior)};
 const state=stores({current:{_id:productId,template:prior},existing:[priorRecord]});
 const first=normalizeTemplate({...raw,designUuid:userSupplied});
 const second=normalizeTemplate(raw);
 const {designUuid}=await savePrintRevision({...state,productId,next:first,expectedVersion:prior.version,now});
 assert.equal(isDesignUuid(designUuid),true);
 assert.notEqual(designUuid,userSupplied);
 assert.notEqual(designUuid,first.version);
 assert.equal(state.current.designUuid,designUuid);
 assert.deepEqual(await savePrintRevision({...state,productId,next:second,expectedVersion:first.version,now}),{designUuid});
 assert.equal(state.current.designUuid,designUuid);
 assert.notEqual(state.current.template.version,first.version);
 assert.deepEqual(state.recorded[0],priorRecord);
 for(const template of [first,second]){
  const rev=await getPrintRevision({...state,productId,version:template.version});
  assert.equal(rev.designUuid,designUuid);
  assert.equal(rev.templateSha256,templateHash(template));
  assert.equal(Object.hasOwn(rev.template,'designUuid'),false);
 }
 const publicTemplate=publishedPrintTemplate(state.current);
 assert.deepEqual(publicTemplate,second);
 assert.equal(Object.hasOwn(publicTemplate,'designUuid'),false);
 assert.equal(publishedPrintTemplate({...state.current,template:{...second,enabled:false}}),null);
 const inputs={version:second.version,values:{f_name:'Synthetic'}};
 assert.equal(Object.hasOwn(snapshotTemplate(publicTemplate,inputs).template,'designUuid'),false);
 assert.throws(()=>snapshotTemplate(publicTemplate,{...inputs,designUuid}));
});

test('an existing invalid design identity is not replaced by a save',async()=>{
 const prior=normalizeTemplate(raw);
 const state=stores({current:{_id:productId,template:prior,designUuid:'corrupt'}});
 await assert.rejects(savePrintRevision({...state,productId,next:normalizeTemplate(raw),expectedVersion:prior.version,now}),PrintRevisionConflict);
 assert.equal(state.current.designUuid,'corrupt');
 assert.deepEqual(state.recorded,[]);
});
