import test from 'node:test';import assert from 'node:assert/strict';import {planImageReplacement,isSupportedImage} from '../utils/imageReplacement.js';
const current=['old-a','old-b'];
test('replace all only returns uploaded URLs',()=>assert.deepEqual(planImageReplacement({current,expected:current,mode:'all',count:2})(['new-a','new-b']),['new-a','new-b']));
test('replace one keeps image order and unchanged slots',()=>assert.deepEqual(planImageReplacement({current,expected:current,mode:'slot',slot:0,count:1})(['new-a']),['new-a','old-b']));
test('stale snapshot and invalid requests are rejected',()=>{assert.throws(()=>planImageReplacement({current,expected:['wrong'],mode:'all',count:1}),{status:409});assert.throws(()=>planImageReplacement({current,expected:current,mode:'slot',slot:2,count:1}));assert.throws(()=>planImageReplacement({current,expected:current,mode:'all',count:0}));});
test('supported image signatures',()=>{assert.equal(isSupportedImage(Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0])),true);assert.equal(isSupportedImage(Buffer.from('not an image')),false)});
