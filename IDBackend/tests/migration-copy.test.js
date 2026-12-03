import test from 'node:test';import assert from 'node:assert/strict';import {fingerprint,copyDatabase} from '../utils/migration-copy.mjs';
const json={stringify:JSON.stringify};
test('fingerprints compare independent of property order and retain array order',()=>{assert.equal(fingerprint({a:1,b:{z:2,x:3}},json),fingerprint({b:{x:3,z:2},a:1},json));assert.notEqual(fingerprint({a:[1,2]},json),fingerprint({a:[2,1]},json));});
test('wrong target and unclaimed destinations fail before copying',async()=>{await assert.rejects(copyDatabase({source:{},target:{databaseName:'other'},owner:'website',EJSON:json}),/Invalid migration destination/);const source={listCollections:()=>({toArray:async()=>[{name:'users',type:'collection'}]})};const target={databaseName:'sanjusk',collection:()=>({findOne:async()=>null}),listCollections:()=>({hasNext:async()=>true})};await assert.rejects(copyDatabase({source,target,owner:'website',EJSON:json}),/unclaimed/);});

test('Einvite collections are checked under their target names before any write', async () => {
 const source={listCollections:()=>({toArray:async()=>[{name:'users',type:'collection'}]})};
 const calls=[];
 const target={
  databaseName:'sanjusk',
  collection:()=>({findOne:async filter=>{calls.push(filter._id);return {owner:'website'}}}),
  listCollections:filter=>({hasNext:async()=>{calls.push(filter.name);return true}}),
 };
 await assert.rejects(copyDatabase({source,target,owner:'einvite',EJSON:json}),/ownership conflict/);
 assert.deepEqual(calls,['einvite_users','einvite_users']);
});
