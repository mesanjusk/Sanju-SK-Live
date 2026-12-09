import test from 'node:test';
import assert from 'node:assert/strict';
import {createDependencyInventoryHandler,findActiveInventoryAdmin} from '../utils/mediaMaintenanceDependencies.js';

function fixture(overrides={}){
 const db={databaseName:'sanjusk_fresh'};
 const connection={db,readyState:1};
 let reads=0,checks=0,now=1;
 const handler=createDependencyInventoryHandler({connection,
  expectedDatabase:()=>db.databaseName,cloudName:()=> 'ours',
  lookupAdmin:async id=>{checks++;return id==='existing-admin';},now:()=>now,
  collect:async (_,input)=>{reads++;return {readOnly:true,...input,cloudName:undefined,collections:{assets:{records:1}}};},
  ...overrides});
 const run=async ({scope='library',role='admin',id='existing-admin',method='GET',query={scope}}={})=>{
  const out={status:200,headers:{}};
  const res={set(k,v){out.headers[k]=v;return this;},status(code){out.status=code;return this;},json(body){out.body=body;return this;},end(){return this;}};
  await handler({method,query,user:{role,id}},res);
  return out;
 };
 return {run,db,connection,reads:()=>reads,checks:()=>checks,advance:ms=>{now+=ms;}};
}

test('requires explicit persisted admin before returning even a cached sample',async()=>{
 const f=fixture();
 for(const user of [{role:'manager'},{id:'inactive-or-legacy-role'}])assert.equal((await f.run(user)).status,403);
 assert.equal(f.reads(),0);
 const first=await f.run();
 assert.equal(first.body.limit,50);
 assert.equal(first.body.partial,true);
 assert.equal(first.body.cached,false);
 assert.equal(first.body.database,'sanjusk_fresh');
 assert.equal((await f.run()).body.cached,true);
 assert.equal((await f.run({id:'inactive-or-legacy-role'})).status,403);
 assert.equal(f.reads(),1);
 f.advance(120001);
 assert.equal((await f.run()).body.cached,false);
 assert.equal(f.reads(),2);
 assert.equal((await f.run({scope:'calendar'})).body.limit,5);
 assert.equal(first.headers['Cache-Control'],'private, no-store');
});

test('rejects disallowed database, unknown scope or extra request options without inventory reads',async()=>{
 const f=fixture({expectedDatabase:()=> 'sanjusk'});
 assert.equal((await f.run()).status,503);
 assert.equal((await f.run({scope:'toString'})).status,400);
 assert.equal((await f.run({scope:['calendar']})).status,400);
 assert.equal((await f.run({query:{scope:'library',limit:9000}})).status,400);
 assert.equal((await f.run({method:'HEAD'})).status,405);
 assert.equal(f.reads(),0);
 assert.equal(f.checks(),0);
});

test('limits load by allowing only one scan at a time and cooling down failures',async()=>{
 let start;const started=new Promise(resolve=>{start=resolve;});
 let fail;const scanning=new Promise((_,reject)=>{fail=reject;});
 const f=fixture({collect:async()=>{start();return scanning;}});
 const pending=f.run();
 await started;
 const busy=await f.run({scope:'print'});
 assert.equal(busy.status,429);
 assert.equal(busy.headers['Retry-After'],'15');
 fail(Error('connection string and private URL should never be returned'));
 const failed=await pending;
 assert.equal(failed.status,503);
 assert.doesNotMatch(JSON.stringify(failed),/connection string|private URL/);
 assert.equal((await f.run({scope:'calendar'})).status,429);
});

test('real bounded collector returns only aggregate counts, never stored identifiers or URLs',async()=>{
 const databaseName='sanjusk_fresh';
 const db={databaseName,collection(name){return {find(query,options){
  assert.equal(options.projection._id,0);
  assert.equal(options.limit,51);
  return {async *[Symbol.asyncIterator](){if(name==='assets')yield {originalUrl:'https://private.example/client-record',_id:'customer-id'};},async close(){}};
 }}}};
 const f=fixture({connection:{db,readyState:1},collect:undefined});
 const response=await f.run();
 assert.equal(response.status,200);
 assert.equal(response.body.collections.assets.fields.originalUrl.classes.external,1);
 assert.equal(response.body.limitPerCollection,50);
 assert.doesNotMatch(JSON.stringify(response),/private\.example|customer-id|client-record/);
});

test('explicitly disabled admins cannot get counts, while legacy active admins without the flag can',async()=>{
 const accounts={'existing-admin':{role:'admin'},'disabled-admin':{role:'admin',isActive:false},'active-admin':{role:'admin',isActive:true}};
 const users={async findOne(filter,options){
  assert.deepEqual(filter.$or,[{isActive:true},{isActive:{$exists:false}}]);
  assert.equal(filter.role,'admin');
  assert.deepEqual(options.projection,{_id:1});
  const row=accounts[filter._id];
  return row?.role===filter.role&&(row.isActive===true||!Object.hasOwn(row,'isActive'))?{_id:filter._id}:null;
 }};
 const f=fixture({lookupAdmin:id=>findActiveInventoryAdmin(users,id)});
 assert.equal((await f.run({id:'disabled-admin'})).status,403);
 assert.equal(f.reads(),0);
 assert.equal((await f.run()).status,200);
 assert.equal((await f.run({id:'active-admin'})).body.cached,true);
 assert.equal((await f.run({id:'disabled-admin'})).status,403);
 assert.equal(f.reads(),1);
});
