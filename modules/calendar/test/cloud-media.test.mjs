import test from 'node:test';
import assert from 'node:assert/strict';
import {storeCalendarMedia,loadCalendarMedia} from '../lib/cloud-media.mjs';
const bytes=Buffer.from('original');
test('private calendar originals are verified and referenced with scope',async()=>{
 process.env.CLOUDINARY_CLOUD_NAME='testcloud';process.env.CLOUDINARY_API_KEY='test-key';process.env.CLOUDINARY_API_SECRET='test-secret';
 let saved;const db={collection(name){assert.equal(name,'assets');return {updateOne:async(filter,update)=>{saved=update.$setOnInsert},findOne:async(filter)=>saved&&Object.entries(filter).every(([k,v])=>saved[k]===v)?saved:null}}};
 const client={config(){},uploader:{upload_stream(opts,done){assert.equal(opts.type,'authenticated');assert.equal(opts.overwrite,false);return {end(b){done(null,{asset_id:'provider',public_id:opts.public_id,type:'authenticated',resource_type:'image',format:'png',version:1,bytes:b.length,width:100,height:100})}}}},utils:{private_download_url(){return 'https://api.cloudinary.com/v1_1/testcloud/image/download?signature=fake'}}};
 const fetcher=async()=>new Response(bytes);
 const id=await storeCalendarMedia(db,bytes,'png','centre-a','original',{client,fetcher});
 assert.equal(saved.visibility,'private');assert.equal(saved.originalUrl,undefined);assert.deepEqual(await loadCalendarMedia(db,id,'centre-a','original',{client,fetcher}),bytes);
 await assert.rejects(()=>loadCalendarMedia(db,id,'centre-b','original',{client,fetcher}));
 await assert.rejects(()=>loadCalendarMedia(db,id,'centre-a','original',{client,fetcher:async()=>new Response('modified')}));
});
