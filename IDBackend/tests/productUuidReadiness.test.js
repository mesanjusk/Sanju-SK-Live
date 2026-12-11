import test from 'node:test';
import assert from 'node:assert/strict';
import { createProductUuidReadinessHandler,hasProductUuidIndex } from '../utils/productUuidReadiness.js';

const index={name:'listing_product_uuid_unique',key:{productUuid:1},unique:true,partialFilterExpression:{productUuid:{$type:'string'}}};
function fixture(run=async()=>[index]){
 const calls=[];
 const config={mode:'fresh',database:'sanjusk_fresh'};
 const db={databaseName:'sanjusk_fresh',collection(name){
  calls.push(name);
  return {listIndexes(options){assert.deepEqual(options,{maxTimeMS:3000});return {toArray:run};}};
 }};
 const connection={readyState:1,db};
 const handler=createProductUuidReadinessHandler({connection,runtime:()=>config,
  lookupAdmin:async(id,requestedDb)=>{calls.push('admin');assert.equal(requestedDb,db);return id==='active-admin';}});
 function request({method='GET',query={},user={id:'active-admin',role:'admin'}}={}){
  const result={status:200,headers:{}};
  return handler({method,query,user},{
   status(code){result.status=code;return this;},set(name,value){result.headers[name]=value;return this;},
   json(body){result.body=body;return result;},end(){return result;},sendStatus(code){result.status=code;return result;},
  });
 }
 return {request,calls,config,connection};
}

test('only a registered active admin can run the GET-only, input-free UUID readiness diagnostic',async()=>{
 const f=fixture();
 assert.equal((await f.request({user:null})).status,403);
 assert.equal((await f.request({user:{id:'active-admin',role:'manager'}})).status,403);
 assert.equal((await f.request({user:{id:'inactive',role:'admin'}})).status,403);
 assert.equal((await f.request({method:'HEAD'})).status,405);
 assert.equal((await f.request({method:'POST'})).status,405);
 assert.equal((await f.request({query:{mode:'embedded'}})).status,400);
 assert.deepEqual(f.calls,['admin']);
});

test('incorrect or inactive database is rejected before looking up an account or index',async()=>{
 const f=fixture();
 f.config.database='sanjusk';
 assert.deepEqual(await f.request(),{status:503,headers:{'Cache-Control':'private, no-store'},body:{
  target:'unverified',index:'unchecked',runtimeRead:'unchecked'}});
 f.config.mode='preview';
 assert.equal((await f.request()).status,503);
 f.config.mode='fresh';
 f.config.database='sanjusk_fresh';
 f.connection.readyState=0;
 assert.equal((await f.request()).status,503);
 assert.deepEqual(f.calls,[]);
});

test('the database role, not index names or raw driver errors, determines the report',async()=>{
 const f=fixture();
 assert.deepEqual(await f.request(),{status:200,headers:{'Cache-Control':'private, no-store'},body:{
  target:'verified',mode:'fresh',index:'ready',runtimeRead:'verified'}});
 assert.deepEqual(f.calls,['admin','listings']);
 for(const extra of [{unique:false},{key:{productUuid:1,tenant:1}},
  {partialFilterExpression:{productUuid:{$type:'string'},active:true}},{partialFilterExpression:undefined},{name:'other'}]){
  assert.equal(hasProductUuidIndex([{...index,...extra}]),false);
 }
 const missing=fixture(async()=>[]);
 assert.deepEqual((await missing.request()).body,{target:'verified',mode:'fresh',index:'missing-or-mismatched',runtimeRead:'verified'});
 for(const code of [13,89]){
  const failing=fixture(async()=>{throw Object.assign(new Error('private URI and index names'),{code});});
  assert.deepEqual((await failing.request()).body,{target:'verified',mode:'fresh',index:'unchecked',runtimeRead:code===13?'denied':'unavailable'});
 }
});

test('overlapping authorized requests share one read and discard results if runtime changes',async()=>{
 let release,entered;
 const ready=new Promise(resolve=>{entered=resolve;});
 const f=fixture(()=>{entered();return new Promise(resolve=>{release=resolve;});});
 const first=f.request(),second=f.request();
 await ready;
 f.config.mode='embedded';
 release([index]);
 assert.deepEqual((await Promise.all([first,second])).map(report=>report.status),[503,503]);
 assert.deepEqual(f.calls,['admin','admin','listings']);
});
