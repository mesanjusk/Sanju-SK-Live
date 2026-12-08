import test from 'node:test';
import assert from 'node:assert/strict';
import {serialize} from 'node:v8';
import {buildResetBatch} from '../utils/mediaMaintenance.js';
// CI's pure unit-test phase does not install backend packages. Inject a deterministic serializer.
const BSON={serialize};
const cloud='https://res.cloudinary.com/old/image/upload/v1/test.png';
function db(rows){return {collection(name){return {find(filter){if(name==='calendar_artwork')assert.deepEqual(filter.approved,{$ne:true});return {sort(){return {async *[Symbol.asyncIterator](){yield* (rows[name]||[])}}}}}}}}}
test('reset preview keeps Cloudinary references, aligns IDs and skips empty changes',async()=>{
 const rows={listings:[{_id:'1',images:[cloud,'https://legacy.example/a.png'],imageAssetIds:['id',null]},{_id:'2',images:[cloud]}],centers:[{_id:'3',details:{logo:'data:image/png;base64,YQ=='}}]};
 const a=await buildResetBatch(db(rows),BSON),b=await buildResetBatch(db(rows),BSON);
 assert.equal(a.summary.records,2);assert.equal(a.summary.digest,b.summary.digest);
 assert.deepEqual(a.rows.find(r=>r.collection==='listings').update.$set,{images:[cloud],imageAssetIds:['id']});
 assert.deepEqual(a.rows.find(r=>r.collection==='centers').update.$unset,{'details.logo':''});
 rows.listings[0].images[1]='https://legacy.example/b.png';assert.notEqual((await buildResetBatch(db(rows),BSON)).summary.digest,a.summary.digest);
});
