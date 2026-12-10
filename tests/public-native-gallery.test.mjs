import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {filterSupplementalCards} from '../IDFrontend/src/components/mobile/catalogueFilter.mjs';

const fixtureId='0123456789abcdef01234567';
const otherId='0123456789abcdef01234568';
const url=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const fixtureSnapshot=await readFile(new URL('../unified/snapshot.mjs',import.meta.url),'utf8');
const fixtureCards=await readFile(new URL('../unified/catalogue-cards.mjs',import.meta.url),'utf8');
const fixtureRoute=await readFile(new URL('../unified/catalogue-route.js',import.meta.url),'utf8');
const mockKey='sk.public-native-gallery-fixture';
const snapshot=url(fixtureSnapshot
  .replace("import 'server-only';",'')
  .replace("import {MongoClient,ObjectId} from 'mongodb';",
    "const MongoClient=class { async connect(){return this} db(){return globalThis[Symbol.for('"+mockKey+"')]} }; const ObjectId=String;")
  .replace("import {withSeoSlug} from './sk-product-seo.mjs';","const withSeoSlug=row=>row;")
  .replace("import {defaultPrices} from '../app/(calendar)/lib/orders.mjs';","const defaultPrices=[];")
  .replace("'./sk-catalogue-cards.mjs'",JSON.stringify(url(fixtureCards))));
const {GET}=await import(url(fixtureRoute
  .replace("import { NextResponse } from 'next/server';","const NextResponse=Response;")
  .replace("'@/lib/sk-snapshot.mjs'",JSON.stringify(snapshot))
  .replace("'@/lib/sk-catalogue-cards.mjs'",JSON.stringify(url(fixtureCards)))));
const request=(query='')=>GET({nextUrl:new URL('https://example.test/api/sk-unified/catalogue'+query)});

test('real signed-out catalogue GET includes only source-published cards with legacy destinations',async()=>{
  const old=process.env.SK_SNAPSHOT_URI;
  const oldFresh=process.env.NEXT_PUBLIC_SK_FRESH_START;
  process.env.SK_SNAPSHOT_URI='fixture-read-only';
  process.env.NEXT_PUBLIC_SK_FRESH_START='0';
  const events=[];
  globalThis[Symbol.for(mockKey)]={collection(name){
    if(name==='calendar_settings')return {find:(query,opts)=>{
      assert.deepEqual(opts.projection,{items:1,published:1});
      return {toArray:async()=>[{_id:'formats',published:{'table-6':false,'wall-3':false,'wall-6':false}}]};
    }};
    assert.equal(name,'einvite_themes');
    return {
      find(query,{projection}) {
        assert.deepEqual(query,{isPublished:true,type:'WEBSITE'});
        assert.equal(projection.customerId,undefined);
        return {sort:()=>({toArray:async()=>[{_id:fixtureId,name:'Dahlia',eventCategory:'Wedding',previewImage:'https://res.cloudinary.com/demo/image/upload/v1/decor.png'}]})};
      },
      aggregate(query){
        events.push(query);
        assert.deepEqual(query[0],{$match:{type:'PDF',isPublished:true}});
        assert.deepEqual(query[3],{$match:{'layout.0.pages.0':{$exists:true}}});
        return {toArray:async()=>[
          {_id:fixtureId,name:'Lotus',pageCount:2,previewImage:'/wedding-pdfs/covers/floral.svg'},
          {_id:otherId,name:'No layout',pageCount:0},
        ]};
      },
    };
  }};
  try {
    const response=await request('?view=gallery');
    assert.equal(response.status,200);
    assert.equal(response.headers.get('Cache-Control'),'no-store');
    const {version,galleryCards}=await response.json();
    assert.equal(version,1);
    assert.deepEqual(galleryCards.map(({key,href})=>[key,href]),[
      ['calendar:table:3','/calendar?type=table&format=3'],
      ['wedding-pdf:'+fixtureId,'/wedding-pdfs/'+fixtureId],
      ['invitation:'+fixtureId,'/invitations/design/'+fixtureId],
    ]);
    assert.deepEqual(galleryCards.map(x=>x.actionLabel),['View product','View product','View product']);
    assert.equal(galleryCards.find(x=>x.source==='calendar').image,null);
    assert.equal(galleryCards.find(x=>x.source==='wedding-pdf').image,'/wedding-pdfs/covers/floral.svg');
    assert.deepEqual(filterSupplementalCards(galleryCards,{catalogueSource:'invitation'},'e-invite wedding').map(x=>x.title),['Dahlia']);
    assert.deepEqual(filterSupplementalCards(galleryCards,null,'wedding-pdf:'+fixtureId).map(x=>x.title),['Lotus']);
    assert.deepEqual(filterSupplementalCards(galleryCards,{_id:'physical-only'},'lotus'),[]);
    assert.ok(galleryCards.every(x=>!Object.hasOwn(x,'productUuid')&&!Object.hasOwn(x,'editorHref')));
    assert.deepEqual(Object.keys(await (await request()).json()),['themes','calendars','weddingPdfs']);
    assert.equal(events.length,2);
    globalThis[Symbol.for(mockKey)]={collection:()=>{throw Error('fixture failure')}};
    assert.equal((await request('?view=gallery')).status,503);
  } finally {
    delete globalThis[Symbol.for(mockKey)];
    delete globalThis.skSnapshotClient;
    if(old===undefined)delete process.env.SK_SNAPSHOT_URI;else process.env.SK_SNAPSHOT_URI=old;
    if(oldFresh===undefined)delete process.env.NEXT_PUBLIC_SK_FRESH_START;else process.env.NEXT_PUBLIC_SK_FRESH_START=oldFresh;
  }
});

test('the shared storefront loader recovers a cold 503 with one no-store GET',async()=>{
  const {loadNativeGallery}=await import('../unified/native-gallery-client.mjs');
  const response={version:1,galleryCards:[{key:'fixture'}]};
  const state=new AbortController();
  let calls=0,delays=0;
  const result=await loadNativeGallery({signal:state.signal,wait:async(signal)=>{
    assert.equal(signal,state.signal); delays++;
  },fetchImpl:async(path,opts)=>{
    assert.equal(path,'/api/sk-unified/catalogue?view=gallery');
    assert.deepEqual(opts,{cache:'no-store',signal:state.signal});
    return ++calls===1 ? new Response('booting',{status:503}) : Response.json(response);
  }});
  assert.deepEqual(result,response);
  assert.equal(calls,2);
  assert.equal(delays,1);
});

test('a repeated 503 is an error, while 403 and malformed success never retry',async()=>{
  const {loadNativeGallery}=await import('../unified/native-gallery-client.mjs');
  for(const [status,count] of [[503,2],[403,1],[200,1]]){
    let calls=0;
    await assert.rejects(loadNativeGallery({signal:new AbortController().signal,wait:async()=>{},fetchImpl:async()=>{
      calls++; return Response.json({}, {status});
    }}),/unavailable|Invalid studio catalogue/);
    assert.equal(calls,count);
  }
});

test('aborting during the real retry wait prevents the second GET',async()=>{
  const {loadNativeGallery}=await import('../unified/native-gallery-client.mjs');
  const controller=new AbortController();
  let calls=0;
  const promise=loadNativeGallery({signal:controller.signal,fetchImpl:async()=>{
    calls++; setTimeout(()=>controller.abort(),10); return new Response('booting',{status:503});
  }});
  await assert.rejects(promise,{name:'AbortError'});
  assert.equal(calls,1);
});

test('simultaneous Home and Products subscribers share one request but not settled content',async()=>{
  const {createNativeGallerySubscriber}=await import('../unified/native-gallery-client.mjs');
  const home=new AbortController(), products=new AbortController();
  let starts=0,resolve;
  let release;
  const began=new Promise(r=>release=r);
  const subscribe=createNativeGallerySubscriber(async({signal})=>{
    starts++;
    if(starts>1)return {version:1,galleryCards:[]};
    return new Promise(r=>{resolve=r; release(signal);});
  });
  const abandoned=subscribe(home.signal);
  const pending=subscribe(products.signal);
  const endpoint=await began;
  home.abort();
  await assert.rejects(abandoned,{name:'AbortError'});
  assert.deepEqual(starts,1);
  assert.equal(endpoint.aborted,false);
  resolve({version:1,galleryCards:[{key:'previously-published'}]});
  assert.equal((await pending).galleryCards.length,1);
  assert.deepEqual((await subscribe(new AbortController().signal)).galleryCards,[]);
  assert.equal(starts,2);
});

test('cancelling the last subscriber aborts the underlying in-flight read',async()=>{
  const {createNativeGallerySubscriber}=await import('../unified/native-gallery-client.mjs');
  const controller=new AbortController();
  let began, stopped;
  const started=new Promise(resolve=>began=resolve);
  const aborted=new Promise(resolve=>stopped=resolve);
  const subscribe=createNativeGallerySubscriber(async({signal})=>new Promise((resolve,reject)=>{
    signal.addEventListener('abort',()=>{stopped();reject(signal.reason);},{once:true});
    began();
  }));
  const pending=subscribe(controller.signal);
  await started;
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
  await aborted;
});
