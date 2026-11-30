import test from 'node:test';import assert from 'node:assert/strict';import {assetBytes,assetKey,verifyAsset} from '../utils/calendarAssetCopy.mjs';
test('binary conversion and deterministic private IDs',()=>{const b=Buffer.from('artwork');assert.deepEqual(assetBytes({buffer:b,position:b.length}),b);assert.equal(assetKey(b,'original'),assetKey(Buffer.from('artwork'),'original'));assert.notEqual(assetKey(b,'original'),assetKey(b,'preview'));assert.throws(()=>assetBytes('artwork'))});
test('unsigned access must fail and signed original must match',async()=>{const b=Buffer.from('artwork');const cloud={uploader:{upload_stream:(opts,cb)=>({end:()=>cb(null,{type:opts.type,public_id:opts.public_id,bytes:b.length,format:'png',version:1})})},url:(id,o)=>'https://res.cloudinary.com/demo/image/authenticated/'+(o.sign_url?'signed':'unsigned')};
const f=async u=>u.endsWith('unsigned')?new Response(null,{status:401}):new Response(b);
assert.equal((await verifyAsset(cloud,b,'original',f)).type,'authenticated');
await assert.rejects(verifyAsset(cloud,b,'original',async()=>new Response(b)),/Unsigned/);
await assert.rejects(verifyAsset(cloud,b,'original',async u=>u.endsWith('unsigned')?new Response(null,{status:401}):new Response('different')),/checksum/)});
