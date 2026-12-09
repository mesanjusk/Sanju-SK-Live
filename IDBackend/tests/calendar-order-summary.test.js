import assert from 'node:assert/strict';
import test from 'node:test';
import {canViewCalendarOrderSummary,readCalendarOrderSummary} from '../utils/calendarOrderSummary.js';

const fresh={SK_STORE_RUNTIME:'fresh',MONGODB_DB:'sanjusk_fresh'};
function database(rows,databaseName='sanjusk_fresh'){
  const calls=[];
  const connection={readyState:1,db:{databaseName,collection:name=>{
    calls.push(name);
    return {aggregate:(steps,options)=>{calls.push(steps,options);return {toArray:async()=>rows};}};
  }}};
  return {connection,calls};
}
test('a Calendar request summary is limited to order-enabled Admin or Manager',()=>{
  assert.equal(canViewCalendarOrderSummary({role:'admin'}),true);
  assert.equal(canViewCalendarOrderSummary({role:'manager'}),true);
  assert.equal(canViewCalendarOrderSummary({role:'manager',permissions:{canManageOrders:false}}),false);
  assert.equal(canViewCalendarOrderSummary({role:'staff',permissions:{canManageOrders:true}}),false);
  assert.equal(canViewCalendarOrderSummary({role:'viewer'}),false);
  assert.equal(canViewCalendarOrderSummary(null),false);
});
test('native requests are counted from a bounded aggregate and no source document can leave it',async()=>{
  const {connection,calls}=database([
    {_id:'table',count:5,customerName:'not returned'},
    {_id:'wall',count:2},
    {_id:'product',count:1,phone:'not returned'},
    {_id:'other',count:1,centreId:'not returned'},
    {_id:'unknown field',count:1000},
  ]);
  const result=await readCalendarOrderSummary(connection,fresh);
  assert.equal(calls[0],'calendar_orders');
  assert.deepEqual(calls[1],[
    {$limit:251},
    {$group:{_id:{$cond:[{$in:['$type',['table','wall','product']]},'$type','other']},count:{$sum:1}}},
  ]);
  assert.deepEqual(calls[2],{allowDiskUse:false,maxTimeMS:1500});
  assert.deepEqual(result,{available:true,count:9,capped:false,byType:{table:5,wall:2,product:1,other:1}});
});
test('oversized collections show a lower bound with no partial category counts',async()=>{
  const {connection}=database([{_id:'product',count:251}]);
  assert.deepEqual(await readCalendarOrderSummary(connection,fresh),
    {available:true,count:250,capped:true,byType:null});
  assert.deepEqual(await readCalendarOrderSummary(database([]).connection,fresh),
    {available:true,count:0,capped:false,byType:{table:0,wall:0,product:0,other:0}});
});
test('standalone, disconnected, wrong DB, and inherited runtime keys make no query',async()=>{
  const {connection,calls}=database([]);
  for(const [conn,env] of [
    [connection,{}],[connection,{...fresh,SK_STORE_RUNTIME:'preview'}],
    [connection,{...fresh,SK_STORE_RUNTIME:'toString'}],
    [connection,{...fresh,MONGODB_DB:'another'}],
    [{...connection,readyState:0},fresh],
    [{...connection,db:{...connection.db,databaseName:'sanjusk'}},fresh],
  ]){
    assert.equal(await readCalendarOrderSummary(conn,env),null);
  }
  assert.deepEqual(calls,[]);
  assert.equal((await readCalendarOrderSummary(database([],'sanjusk').connection,
    {SK_STORE_RUNTIME:'embedded',MONGODB_DB:'sanjusk'})).available,true);
});
