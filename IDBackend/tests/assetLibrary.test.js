import test from 'node:test';
import assert from 'node:assert/strict';
// Test the pure record builder without importing application dependencies.
import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
const source=readFileSync(new URL('../utils/assetLibrary.js',import.meta.url),'utf8');
const body=source.slice(source.indexOf('export function assetRecord'),source.indexOf('export function assetCollection')).replace('export function','function');
const assetRecord=new Function('createHash','randomUUID',body+'\nreturn assetRecord;')(createHash,randomUUID);
const upload={asset_id:'provider-id',public_id:'sk/example',version:1,resource_type:'image',type:'upload',secure_url:'https://res.cloudinary.com/example/image/upload/v1/sk/example.png',width:5400,height:3600,bytes:1234,format:'png'};
test('original dimensions and immutable provider version are retained',()=>{const a=assetRecord(upload);assert.equal(a.width,5400);assert.equal(a.originalUrl,upload.secure_url);assert.notEqual(a._id,assetRecord({...upload,version:2})._id);assert.equal(a._id,assetRecord(upload)._id)});
test('private uploads and non-Cloudinary URLs cannot enter reusable public library',()=>{assert.throws(()=>assetRecord({...upload,type:'authenticated'}));assert.throws(()=>assetRecord({...upload,secure_url:'https://example.org/image.png'}));});
