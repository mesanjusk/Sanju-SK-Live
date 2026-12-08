import test from 'node:test';
import assert from 'node:assert/strict';
import {binaryBytes,logoBytes,classifyUrl,inventoryCounter} from '../utils/mediaMigrationInventory.js';
import {stagePrivateCalendarAsset} from '../utils/privateCalendarAsset.js';
test('inventory does not deduplicate across private scopes',()=>{
 const stats=inventoryCounter(),bytes=Buffer.from('sample');
 stats.add(bytes,'centre-a');stats.add(bytes,'centre-b');stats.add(bytes,'centre-a');
 assert.equal(stats.counts.duplicatesWithinScope,1);assert.equal(stats.counts.bytes,18);
 assert.deepEqual(binaryBytes(new Uint8Array([1,2])),Buffer.from([1,2]));
 assert.deepEqual(logoBytes('data:image/png;base64,YQ=='),Buffer.from('a'));
 assert.equal(logoBytes('data:text/plain;base64,YQ=='),null);
});
test('storage classification distinguishes current public, protected and other Cloudinary',()=>{
 assert.equal(classifyUrl('https://res.cloudinary.com/current/image/authenticated/a.jpg','current'),'currentCloudinaryProtected');
 assert.equal(classifyUrl('https://res.cloudinary.com/current/image/upload/a.jpg','current'),'currentCloudinaryPublic');
 assert.equal(classifyUrl('https://res.cloudinary.com/old/image/upload/a.jpg','current'),'otherCloudinary');
 assert.equal(classifyUrl('https://example.org/a.jpg','current'),'external');
});
const bytes=Buffer.from('original');
function fake({type='authenticated',download=bytes}={}){
 const cloudinary={config:()=>({cloud_name:'current'}),uploader:{upload_stream:(options,done)=>({end(b){assert.equal(options.type,'authenticated');assert.equal(options.overwrite,false);done(null,{asset_id:'id',public_id:options.public_id,version:1,type,resource_type:'image',format:'png',bytes:b.length,width:10,height:10});}})},utils:{private_download_url:(id,format,opts)=>{assert.equal(opts.type,'authenticated');return 'https://api.cloudinary.com/v1_1/current/image/download?signature=fake';}}};
 return {cloudinary,fetcher:async()=>new Response(download)};
}
test('private stage verifies exact bytes and returns metadata without a delivery URL',async()=>{
 const result=await stagePrivateCalendarAsset({...fake(),bytes,format:'png',scope:'centre-a',role:'original'});
 assert.equal(result.visibility,'private');assert.equal(result.status,'staged');assert.equal(result.originalUrl,undefined);assert.equal(result.bytes,bytes.length);
});
test('rejects public delivery or changed bytes',async()=>{
 await assert.rejects(()=>stagePrivateCalendarAsset({...fake({type:'upload'}),bytes,format:'png',scope:'centre-a',role:'original'}));
 await assert.rejects(()=>stagePrivateCalendarAsset({...fake({download:Buffer.from('changed!')}),bytes,format:'png',scope:'centre-a',role:'original'}));
});
