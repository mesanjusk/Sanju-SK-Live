import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import test from 'node:test';
import {createOrderSyncAdapter} from '../utils/orderSyncDelivery.js';

const secret='test-only-shared-secret';
const env={MIS_ORDER_WEBHOOK_URL:'https://receiver.example.invalid/api/website-orders/webhook',
  MIS_ORDER_WEBHOOK_SECRET:secret};
const reference='abcdef0123456789abcdef01';
const first='2026-12-09T02:00:00.000Z',second='2026-12-09T03:00:00.000Z';
function order(at,stage='design_in_progress'){
  return {_id:reference,title:'Enquiry',quantity:4,workflowStatus:stage,status:'pending_quote',
    artworkStatus:'not_submitted',amountPaise:10000,history:[{createdAt:at}],
    updatedAt:'2026-12-10T00:00:00.000Z',
    customer:{name:'Fixture',phone:'9876543210',privateField:'not sent'},
    trackingTokenHash:'not sent',adminNotes:'not sent'};
}
test('authenticated snapshots are stable across resync and a unique-ref inbox keeps only the latest',async()=>{
  const inbox=new Map(),calls=[];
  const post=async(url,raw,{headers,maxRedirects,timeout})=>{
    assert.equal(url,env.MIS_ORDER_WEBHOOK_URL);
    assert.equal(maxRedirects,0);
    assert.equal(timeout,4500);
    assert.equal(headers['X-SK-Signature'],createHmac('sha256',secret).update(raw).digest('hex'));
    const payload=JSON.parse(raw),ref=payload.order.reference;
    assert.equal(headers['X-SK-Order-ID'],ref);
    assert.equal(payload.event,headers['X-SK-Event']);
    assert.equal(payload.source,'sanjusk.in');
    assert.equal(payload.order.customer.privateField,undefined);
    assert.equal(payload.order.trackingTokenHash,undefined);
    assert.equal(payload.order.adminNotes,undefined);
    assert.match(headers['Idempotency-Key'],/^[a-f0-9]{64}$/);
    calls.push({payload,key:headers['Idempotency-Key']});
    const old=inbox.get(ref);
    if(old&&old.occurredAt>payload.occurredAt)return {status:200,data:{accepted:true,stale:true}};
    inbox.set(ref,{...payload,reviewStatus:old?.reviewStatus??'new'});
    return {status:200,data:{accepted:true}};
  };
  const sync=createOrderSyncAdapter({post,env,warn:()=>assert.fail('unexpected warning')});
  assert.deepEqual(await sync(order(first),'order.enquiry.created'),{configured:true,sent:true});
  inbox.get(reference).reviewStatus='linked';
  const latest=order(second,'awaiting_approval');
  await sync(latest,'order.design.updated');
  assert.equal(calls[1].payload.event,'order.updated');
  assert.equal(calls[1].payload.occurredAt,second);
  await sync({...latest,updatedAt:'2026-12-11T00:00:00.000Z'},'order.resync');
  assert.equal(calls[1].key,calls[2].key);
  assert.notEqual(calls[0].key,calls[1].key);
  await sync(order(first),'order.resync');
  assert.equal(inbox.size,1);
  assert.equal(inbox.get(reference).order.workflowStatus,'awaiting_approval');
  assert.equal(inbox.get(reference).reviewStatus,'linked');
});
test('no send when unconfigured or invalid; only positive acknowledgements count',async()=>{
  let sent=0,warnings=[];
  const post=async()=>{sent++;return {status:200,data:{notTheInbox:true}};};
  for(const settings of [{},{...env,MIS_ORDER_WEBHOOK_URL:'http://receiver.invalid'},
    {...env,MIS_ORDER_WEBHOOK_URL:'https://user:pass@receiver.invalid'}]){
    const sync=createOrderSyncAdapter({post,env:settings});
    assert.deepEqual(await sync(order(first),'order.updated'),{configured:false,sent:false});
  }
  const sync=createOrderSyncAdapter({post,env,warn:(...msg)=>warnings.push(msg)});
  assert.deepEqual(await sync(order(first),'order.updated'),{configured:true,sent:false});
  assert.deepEqual(await sync(order(first),'unknown'),{configured:true,sent:false});
  assert.equal(sent,1);
  assert.equal(warnings.length,2);
});
test('timeouts are not retried and errors never print the request or endpoint',async()=>{
  let calls=0,warnings=[];
  const sync=createOrderSyncAdapter({env,warn:(...msg)=>warnings.push(msg),
    post:async()=>{calls++;throw Object.assign(Error(env.MIS_ORDER_WEBHOOK_URL+' '+secret),
      {code:'ETIMEDOUT'});}});
  assert.deepEqual(await sync(order(first),'order.updated'),{configured:true,sent:false});
  assert.equal(calls,1);
  assert.deepEqual(warnings,[['MIS order sync failed','ETIMEDOUT']]);
});

test('reassignment and task planning never refresh the external snapshot or idempotency key',async()=>{
  const messages=[];
  const sync=createOrderSyncAdapter({env,post:async(_,raw,{headers})=>{
    messages.push({body:JSON.parse(raw),key:headers['Idempotency-Key'],signature:headers['X-SK-Signature']});
    return {status:200,data:{accepted:true}};
  }});
  const row={...order(first),history:[{event:'enquiry_created',createdAt:first}]};
  await sync(row,'order.resync');
  const taskAudit=[
    {event:'task_assignment_changed',createdAt:second,
      taskAfter:{staffId:'private-staff-id',priority:'urgent'}},
    {event:'task_planning_changed',createdAt:'2026-12-10T00:00:00.000Z',
      taskAfter:{dueDate:'2026-12-11'}},
  ];
  const tasked={...row,updatedAt:'2026-12-11T00:00:00.000Z',
    assignedStaffName:'Private staff name',taskPriority:'urgent',taskDueDate:'2026-12-11',
    history:[...row.history,...taskAudit]};
  await sync(tasked,'order.resync');
  assert.deepEqual(messages[1],messages[0]);
  await sync({...tasked,artworkStatus:'approved',
    history:[...tasked.history,{event:'artwork_approved',createdAt:'2026-12-12T00:00:00.000Z'}]},
    'order.artwork.decision');
  assert.equal(messages[2].body.occurredAt,'2026-12-12T00:00:00.000Z');
  assert.notEqual(messages[2].key,messages[1].key);
});

test('no-history legacy resyncs use an immutable timestamp after the first task audit',async()=>{
  for(const createdAt of [first,undefined]){
    const messages=[];
    const sync=createOrderSyncAdapter({env,post:async(_,raw,{headers})=>{
      messages.push([JSON.parse(raw).occurredAt,headers['Idempotency-Key']]);
      return {status:200,data:{accepted:true}};
    }});
    const legacy={...order(first),createdAt,history:[]};
    await sync(legacy,'order.resync');
    await sync({...legacy,updatedAt:'2026-12-11T00:00:00.000Z',
      history:[{event:'task_assignment_changed',createdAt:second}]},'order.resync');
    assert.deepEqual(messages[0],messages[1]);
    assert.equal(messages[0][0],createdAt??new Date(parseInt(reference.slice(0,8),16)*1000).toISOString());
  }
});
