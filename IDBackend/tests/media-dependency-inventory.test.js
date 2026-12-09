import test from 'node:test';
import assert from 'node:assert/strict';
import {collectDependencies} from '../utils/mediaDependencyInventory.mjs';
const asset='https://res.cloudinary.com/ours/image/upload/v3/personal-secret.jpg';

function fake(tables, calls=[]){
  return {collection(name){return {find(query,options){
    const call={name,query,options,closed:false};calls.push(call);
    return {
      async *[Symbol.asyncIterator](){yield* (tables[name]||[]).slice(0,options.limit);},
      async close(){call.closed=true;},
    };
  }}}};
}
const audit=(tables,scope,limit=2,calls)=>collectDependencies(fake(tables,calls),{scope,limit,cloudName:'ours'});

test('audits projected order background and proof leaves, caps reads, and keeps sensitive values out',async()=>{
  const calls=[];
  const report=await audit({commerceorders:[
    {_id:'secret-order-1',customer:{name:'secret-name'},artworkPreviewUrl:asset,
     originalPrintDesign:{template:{pages:[{background:'/legacy.jpg'}]}},
     printDesign:{template:{pages:[{background:'https://res.cloudinary.com/old/image/upload/private-file.jpg'}]}}},
    {artworkPreviewUrl:'https://external.invalid/secret-attachment.pdf'},
    {artworkPreviewUrl:asset},
  ]},'print',2,calls);
  const orders=report.collections.commerceorders;
  assert.equal(orders.records,2);
  assert.equal(orders.limitReached,true);
  assert.deepEqual(orders.fields.artworkPreviewUrl.classes,{currentCloudinaryPublic:1,external:1});
  assert.deepEqual(orders.fields['originalPrintDesign.template.pages[].background'].classes,{static:1});
  assert.deepEqual(orders.fields['printDesign.template.pages[].background'].classes,{otherCloudinary:1});
  assert.equal(report.disposition,'not-assessed');
  assert.doesNotMatch(JSON.stringify(report),/secret|\.jpg|\.pdf|https:\//);
  const query=calls.at(-1);
  assert.deepEqual(query.options.projection,{_id:0,artworkPreviewUrl:1,'printDesign.template.pages.background':1,'originalPrintDesign.template.pages.background':1});
  assert.deepEqual(query.options.sort,{_id:1});
  assert.equal(query.options.limit,3);
  assert.ok(calls.every(call=>call.closed&&call.options.maxTimeMS===5000&&call.options.batchSize===1));
});
test('classifies Calendar inline logos, bytes, and opaque references separately',async()=>{
  const report=await audit({
    centers:[{details:{logo:'data:image/png;base64,AAAA',logoAssetId:'secret-id'}}],
    calendar_artwork:[{data:Buffer.from([1]),preview:42,originalAssetId:'asset-key'}],
  },'calendar');
  assert.deepEqual(report.collections.centers.fields['details.logo'].classes,{inline:1});
  assert.deepEqual(report.collections.centers.fields['details.logoAssetId'].classes,{identifier:1});
  assert.deepEqual(report.collections.calendar_artwork.fields.data.classes,{binary:1});
  assert.deepEqual(report.collections.calendar_artwork.fields.preview.classes,{unsupported:1});
});
test('caps nested iteration, marks malformed shapes, and hides dynamic theme keys',async()=>{
  const report=await audit({
    einvite_templates:[{pages:Array.from({length:101},()=>({backgroundImageUrl:asset}))},{pages:{backgroundImageUrl:asset}}],
    einvite_themes:[{decorAssets:{sectionImages:{'private-event-key':asset}}}],
  },'invitationCatalog');
  assert.deepEqual(report.collections.einvite_templates.fields['pages[].backgroundImageUrl'],{references:100,malformed:1,truncatedArrays:1,classes:{currentCloudinaryPublic:100}});
  assert.equal(report.collections.einvite_themes.fields['decorAssets.sectionImages.*'].references,1);
  assert.doesNotMatch(JSON.stringify(report),/private-event-key/);
});
test('rejects invalid scope, bound, and Cloudinary config before reads',async()=>{
  const db={collection(){throw Error('must not query')}};
  for(const overrides of [{scope:'toString'},{limit:251},{limit:0},{cloudName:'https://example.com'}]){
    await assert.rejects(collectDependencies(db,{scope:'library',limit:10,cloudName:'ours',...overrides}),/Invalid inventory configuration/);
  }
});

test('samples catalog theme soundtrack and alternate reveal media without returning any record data',async()=>{
  const calls=[];
  const report=await audit({einvite_themes:[
    {decorAssets:{
      musicUrl:'https://res.cloudinary.com/ours/video/upload/v3/soundtrack-secret.mp3',
      revealVideoWebmUrl:'https://res.cloudinary.com/previous/video/upload/v3/reveal-secret.webm',
      revealVideoPosterUrl:'/static/unique-secret-poster.jpg',
      musicName:'Theme title not required for the inventory', revealAssetId:'fixture-registry-id',
    }},
    {decorAssets:{musicUrl:'/static/different-secret.mp3',revealVideoPosterUrl:''}},
    {decorAssets:{musicUrl:'https://example.invalid/not-sampled.mp3'}},
  ]},'invitationCatalog',2,calls);
  const themes=report.collections.einvite_themes;
  assert.equal(themes.records,2);
  assert.equal(themes.limitReached,true);
  assert.deepEqual(themes.fields['decorAssets.musicUrl'].classes,{currentCloudinaryPublic:1,static:1});
  assert.deepEqual(themes.fields['decorAssets.revealVideoWebmUrl'].classes,{otherCloudinary:1});
  assert.deepEqual(themes.fields['decorAssets.revealVideoPosterUrl'].classes,{static:1});
  assert.deepEqual(themes.fields['decorAssets.revealAssetId'].classes,{identifier:1});
  const query=calls.find(call=>call.name==='einvite_themes');
  assert.deepEqual(query.options.projection,{
    _id:0,previewImage:1,revealVideoUrl:1,'decorAssets.sectionImages':1,
    'decorAssets.musicUrl':1,'decorAssets.revealVideoWebmUrl':1,'decorAssets.revealVideoPosterUrl':1,'decorAssets.revealAssetId':1,
  });
  assert.doesNotMatch(JSON.stringify(report),/secret|Theme title|fixture-registry-id|example\.invalid|https:\//);
  assert.ok(calls.every(call=>!['einvite_invitations','einvite_media','einvite_family_members'].includes(call.name)));
});
