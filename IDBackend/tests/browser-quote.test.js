import assert from 'node:assert/strict';
import test from 'node:test';
import {BrowserQuoteConflict,hasUniqueQuoteRequestIndex,issueQuoteSession,prepareBrowserQuote,
  quoteCookie,quoteRequestIndex,quoteSameOrigin,quoteSessionLifetime,readQuoteCookie,
  sanitizeQuotePersonalisation,saveOrReplayBrowserQuote,verifyQuoteSession} from '../utils/browserQuote.js';

import {getBrowserQuoteAttempt,orderQuoteWhatsApp} from '../../IDFrontend/src/components/print/quoteHandoff.mjs';
 
const secret='isolated-test-secret',at=1800000000,requestId='aaaaaaaa-aaaa-4aaa-9aaa-aaaaaaaaaaaa';
const fields={version:'native-v1',values:{f_second:'text 2',f_first:'private text 1'}};
const headers=secure=>quoteCookie+'='+secure.cookie;
const payload={productId:'abcdef0123456789abcdef01',quantity:5,personalisation:sanitizeQuotePersonalisation(fields)};
function sample(){
  const issued=issueQuoteSession(secret,at);
  const session=verifyQuoteSession(readQuoteCookie(headers(issued)),secret,at);
  return {issued,session,attempt:prepareBrowserQuote(session,{scope:issued.scope,requestId},secret,payload)};
}
test('browser ownership requires a genuine unexpired first-party cookie, not a caller-provided scope or ID',()=>{
  const a=sample(), b=sample();
  assert.equal(a.session.scope,a.issued.scope);
  assert.notEqual(a.issued.scope,a.issued.cookie);
  assert.notEqual(a.attempt.key,a.attempt.trackingToken);
  assert.notEqual(a.attempt.key,b.attempt.key);
  for(const invalid of [null,headers(a.issued),a.issued.scope,a.issued.cookie.slice(0,-1)+'z'])
    assert.equal(verifyQuoteSession(invalid,secret,at),null);
  assert.equal(readQuoteCookie(headers(a.issued)+'; '+headers(b.issued)),null);
  assert.equal(verifyQuoteSession(a.issued.cookie,'incorrect',at),null);
  assert.equal(verifyQuoteSession(a.issued.cookie,secret,at+quoteSessionLifetime),null);
  assert.equal(prepareBrowserQuote(b.session,{scope:a.issued.scope,requestId},secret,payload),null);
  assert.equal(prepareBrowserQuote(a.session,{scope:a.issued.scope,requestId:{}},secret,payload),null);
  assert.equal(quoteSameOrigin('https://www.sanjusk.in','https://www.sanjusk.in'),true);
  assert.equal(quoteSameOrigin('https://foo.sanjusk.in','https://www.sanjusk.in'),false);
  assert.equal(quoteSameOrigin(null,'https://www.sanjusk.in'),false);
});
test('editable fields are bounded and key ordering does not change a retried request fingerprint',()=>{
  const {issued,session,attempt}=sample();
  const reversed={...payload,personalisation:sanitizeQuotePersonalisation({version:'native-v1',values:{
    f_first:'private text 1',f_second:'text 2',
  }})};
  assert.deepEqual(prepareBrowserQuote(session,{scope:issued.scope,requestId},secret,reversed),attempt);
  for(const wrong of [{...fields,values:[]},{...fields,values:{f_b:'x'.repeat(301)}},
    {...fields,values:{invalid:'text'}},{...fields,values:{f_x:'a\nb'}},{...fields,version:{}}]){
    assert.throws(()=>sanitizeQuotePersonalisation(wrong));
  }
  assert.notEqual(prepareBrowserQuote(session,{scope:issued.scope,requestId},secret,
    {...payload,quantity:6}).fingerprint,attempt.fingerprint);
});
test('only a real unique sparse request index is accepted',()=>{
  const valid={name:quoteRequestIndex,unique:true,sparse:true,key:{browserQuoteRequestKey:1}};
  assert.equal(hasUniqueQuoteRequestIndex([valid]),true);
  for(const wrong of [{...valid,unique:false},{...valid,sparse:false},
    {...valid,key:{browserQuoteRequestKey:1,other:1}},
    {...valid,partialFilterExpression:{available:true}}]){
    assert.equal(hasUniqueQuoteRequestIndex([wrong]),false);
  }
  assert.equal(hasUniqueQuoteRequestIndex([]),false);
});
test('parallel first writes and a lost reply return one quote, and changed inputs cannot reuse its reference',async()=>{
  const {attempt,issued,session}=sample(), rows=new Map();
  let created=0;
  const lookup=async key=>rows.get(key);
  const create=async()=>{
    await new Promise(resolve=>setImmediate(resolve));
    if(rows.has(attempt.key))throw Object.assign(Error('duplicate'),{code:11000});
    const order={_id:'abcdef0123456789abcdef02',browserQuoteFingerprint:attempt.fingerprint};
    rows.set(attempt.key,order);created++;return order;
  };
  const results=await Promise.all([saveOrReplayBrowserQuote({attempt,lookup,create}),
    saveOrReplayBrowserQuote({attempt,lookup,create})]);
  assert.equal(created,1);
  assert.equal(results.filter(x=>x.created).length,1);
  const lost=await saveOrReplayBrowserQuote({attempt,lookup,create});
  assert.equal(lost.order._id,results[0].order._id);
  assert.equal(lost.created,false);
  const changed=prepareBrowserQuote(session,{scope:issued.scope,requestId},secret,{...payload,quantity:6});
  await assert.rejects(saveOrReplayBrowserQuote({attempt:changed,lookup,create}),BrowserQuoteConflict);
  assert.equal(created,1);
});


test('WhatsApp includes only the staff-usable reference, public product and quantity',()=>{
  const input={reference:'abcdef0123456789abcdef01',productId:'abcdef0123456789abcdef02',quantity:100,
    trackingToken:'PRIVATE_TRACKING_TOKEN',phone:'9876543210',scope:'PRIVATE_BROWSER_SCOPE',
    customer:{name:'PRIVATE_NAME'},personalisation:{values:{f_name:'PRIVATE_EDITED_MATTER'}}};
  const url=new URL(orderQuoteWhatsApp(input)),text=url.searchParams.get('text');
  assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/919372333633');
  assert.match(text,/Order reference: abcdef0123456789abcdef01/);
  assert.match(text,/products\/abcdef0123456789abcdef02/);
  assert.match(text,/Quantity: 100/);
  assert.doesNotMatch(text,/PRIVATE|9876543210/);
  assert.throws(()=>orderQuoteWhatsApp({...input,reference:'browser ID'}));
});
test('a retry preserves the request ID; an uncertain save does not retry with changed private content',()=>{
  let issued=0;
  const newid=()=>String(++issued);
  const input={productId:'abcdef0123456789abcdef01',personalisation:{version:'v1',values:{f_name:'Sample'}}};
  const first=getBrowserQuoteAttempt(null,input,newid);
  first.uncertain=true;
  assert.equal(getBrowserQuoteAttempt(first,input,newid),first);
  assert.throws(()=>getBrowserQuoteAttempt(first,{...input,quantity:10},newid),/first save/);
  first.uncertain=false;
  assert.notEqual(getBrowserQuoteAttempt(first,{...input,quantity:10},newid).requestId,first.requestId);
});

test('an uncertain legacy fallback never retries a mutable quote',()=>{
  const input={quantity:40,productId:'abcdef0123456789abcdef01'};
  const attempt=getBrowserQuoteAttempt(null,input,()=>'first');
  attempt.uncertain=true;attempt.legacy=true;
  assert.throws(()=>getBrowserQuoteAttempt(attempt,input,()=>'retry'),/check before submitting/);
  assert.throws(()=>getBrowserQuoteAttempt(attempt,{...input,quantity:41},()=>'retry'),/check before submitting/);
});
test('style-only text choices affect the pending quote fingerprint, while layout overrides are rejected',()=>{
  const {issued,session}=sample();
  const base={scope:issued.scope,requestId};
  const styled=sanitizeQuotePersonalisation({...fields,styles:{f_first:{color:'#FF00AA',bold:false}}});
  assert.deepEqual(styled.styles,{f_first:{color:'#ff00aa',bold:false}});
  const a=prepareBrowserQuote(session,base,secret,payload);
  const b=prepareBrowserQuote(session,base,secret,{...payload,personalisation:styled});
  assert.equal(a.key,b.key);
  assert.notEqual(a.fingerprint,b.fingerprint);
  assert.deepEqual(sanitizeQuotePersonalisation({...fields,styles:{}}),payload.personalisation);
  assert.throws(()=>sanitizeQuotePersonalisation({...fields,styles:{f_first:{x:51}}}));
  assert.throws(()=>sanitizeQuotePersonalisation({...fields,width:100}));
});