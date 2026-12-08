import test from 'node:test';
import assert from 'node:assert/strict';
import {retainedListingImages,isCloudinaryUrl} from '../utils/resetLegacyMedia.js';
const good='https://res.cloudinary.com/old/image/upload/v1/a.png';
test('keeps even old Cloudinary account references and aligned IDs',()=>{
 assert.deepEqual(retainedListingImages({images:['https://elsewhere.example/a.png',good,'data:image/png;base64,abc'],imageAssetIds:['x','y','z']}),{images:[good],imageAssetIds:['y']});
 assert.equal(retainedListingImages({images:[good]}),null);
});
test('rejects lookalike URLs and accepts authenticated Cloudinary assets',()=>{
 assert.equal(isCloudinaryUrl('https://res.cloudinary.com.evil.example/c/image/upload/a.png'),false);
 assert.equal(isCloudinaryUrl('https://res.cloudinary.com/c/image/authenticated/a.png'),true);
});
