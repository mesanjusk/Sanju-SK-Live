import test from 'node:test';
import assert from 'node:assert/strict';
import {listingImageCompareAndSet,planProductLibraryAttachment} from '../utils/productAssetUsage.js';

const chosen='a'.repeat(64), prior='b'.repeat(64);
const url='https://res.cloudinary.com/ours/image/upload/v123/library/new-example.jpg';
const old=['https://example.invalid/legacy.jpg','https://res.cloudinary.com/ours/image/upload/v101/old.jpg'];
const current={_id:'product',images:old,imageAssetIds:[null,prior]};
const record={_id:chosen,provider:'cloudinary',visibility:'public',status:'active',resourceType:'image',originalUrl:url};
const input=(overrides={})=>({current,expected:old,mode:'slot',slot:'0',assetId:chosen,fileCount:0,
 cloudName:'ours',assets:{findOne:async(query,options)=>{
  assert.deepEqual(query,{_id:chosen,provider:'cloudinary',visibility:'public',status:'active',resourceType:'image'});
  assert.equal(options.maxTimeMS,3000);return record;
 }},...overrides});

test('keeps actual Cloudinary URLs and prior IDs paired when replacing, appending, or replacing all',async()=>{
 assert.deepEqual(await planProductLibraryAttachment(input()),{images:[url,old[1]],imageAssetIds:[chosen,prior]});
 assert.deepEqual(await planProductLibraryAttachment(input({mode:'append'})),{images:[...old,url],imageAssetIds:[null,prior,chosen]});
 assert.deepEqual(await planProductLibraryAttachment(input({mode:'all'})),{images:[url],imageAssetIds:[chosen]});
 assert.deepEqual(await planProductLibraryAttachment(input({mode:'append',current:{},expected:[]})),{images:[url],imageAssetIds:[chosen]});
 assert.deepEqual(current.images,old);
});
test('does not query a library asset for stale, malformed, mixed or oversized requests',async()=>{
 const assets={findOne(){assert.fail('unexpected library lookup');}};
 for(const params of [{assetId:['a']},{fileCount:1},{mode:'slot',slot:''},{mode:'append',current:{images:['1','2','3','4']},expected:['1','2','3','4']}])
  await assert.rejects(planProductLibraryAttachment(input({assets,...params})),{status:400});
 await assert.rejects(planProductLibraryAttachment(input({assets,expected:[]})),{status:409});
});
test('rejects unavailable records and public URLs on the wrong provider account or path',async()=>{
 for(const bad of [null,{...record,visibility:'private'},{...record,status:'archived'},
  {...record,resourceType:'video'},{...record,originalUrl:url.replace('/ours/','/other/')},
  {...record,originalUrl:url.replace('/upload/','/authenticated/')},{...record,originalUrl:url+'?token=secret'}]){
  await assert.rejects(planProductLibraryAttachment(input({assets:{findOne:async()=>bad}})),{status:400});
 }
});
test('matching both arrays prevents an unnoticed concurrent ref update even with identical URLs',()=>{
 assert.deepEqual(listingImageCompareAndSet(current),{_id:'product',$and:[{images:old},{imageAssetIds:[null,prior]}]});
 const fallback=listingImageCompareAndSet({_id:'product',images:[],imageAssetIds:undefined});
 assert.deepEqual(fallback.$and,[{images:[]},{$or:[{imageAssetIds:{$exists:false}},{imageAssetIds:null},{imageAssetIds:[]}]}]);
});
