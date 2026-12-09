import assert from 'node:assert/strict';
import test from 'node:test';
import {nativeProductDiscovery,nativeProductPage,printDesignManifest,nativeProductSearch,parseNativeProductQuery} from '../unified/catalogue-cards.mjs';

const id='0123456789abcdef01234567';
test('native product identities are distinct and open existing module URLs',()=>{
 const selected=nativeProductDiscovery({
  calendars:[{type:'table',format:'6',packages:[{price:999}],centreToken:'private'}],
  themes:[{id,name:'Invitation',category:'Wedding',customerOrder:'private'}],
  weddingPdfs:[{id,name:'Wedding PDF',pageCount:4,image:'private'}],
 });
 assert.equal(selected.version,1);
 assert.deepEqual(selected.products.map(({reference,nativeId,href})=>({reference,nativeId,href})),[
  {reference:'calendar:table:6',nativeId:'table:6',href:'/calendar?type=table&format=6'},
  {reference:'wedding-pdf:'+id,nativeId:id,href:'/wedding-pdfs/'+id},
  {reference:'invitation:'+id,nativeId:id,href:'/invitations/design/'+id},
 ]);
 for(const entry of selected.products){
  assert.deepEqual(Object.keys(entry),['reference','source','nativeId','title','href','details','manifest']);
 }
});
test('does not invent mappings for malformed, duplicate or incomplete products',()=>{
 const result=nativeProductDiscovery({
  calendars:[{type:'table',format:'6'},{type:'table',format:'6'},{type:'private',format:'7'}],
  themes:[{id:'../../../admin',name:'Unsafe'},{id,name:''}],
  weddingPdfs:[{id,name:'No pages yet',pageCount:0}],
 });
 assert.deepEqual(result.products.map(product=>product.reference),['calendar:table:6']);
});
test('native-product view bounds source, search, page and result size',()=>{
 for(const query of ['source=all','source=private','page=0','page=101','page=00','page=1e2','q='+'x'.repeat(101)]){
  assert.equal(parseNativeProductQuery(new URLSearchParams(query)),null);
 }
 const options=parseNativeProductQuery(new URLSearchParams('source=invitation&page=2&q=floral'));
 assert.deepEqual(options,{source:'invitation',page:2,query:'floral',offset:24,limit:25});
 const themes=Array.from({length:25},(_,i)=>({id:i.toString(16).padStart(24,'0'),name:'Floral '+i}));
 const response=nativeProductPage({themes},options);
 assert.equal(response.hasMore,true);
 assert.equal(response.products.length,24);
 assert.equal(nativeProductPage({themes},{...options,page:100}).hasMore,false);
});

test('reference search uses exact native IDs and treats text queries as literal',()=>{
 assert.deepEqual(nativeProductSearch('wedding-pdf:'+id),{id});
 assert.deepEqual(nativeProductSearch('Floral (set).*'),{literal:'Floral \\(set\\)\\.\\*'});
 assert.equal(nativeProductSearch(''),null);
});

test('native design manifest records only verified capabilities and never claims immutable native revisions',()=>{
 const {products}=nativeProductDiscovery({
  calendars:[{type:'wall',format:'3',pages:['private'],width:300,version:'not-a-layout-revision'}],
  themes:[{id,name:'Web',width:200,version:'private',artwork:'private'}],
  weddingPdfs:[{id,name:'PDF',pageCount:2,version:'not-verified',pages:['private']}],
 });
 assert.deepEqual(products.map(p=>p.manifest),[
  {version:1,reference:'calendar:wall:3',renderer:'calendar',href:'/calendar?type=wall&format=3',
   revision:{kind:'current-published'},layout:{kind:'calendar',format:'3',edition:'wall',sides:'front-back'}},
  {version:1,reference:'wedding-pdf:'+id,renderer:'wedding-pdf',href:'/wedding-pdfs/'+id,
   revision:{kind:'current-published'},layout:{kind:'paged',pageCount:2}},
  {version:1,reference:'invitation:'+id,renderer:'e-invite',href:'/invitations/design/'+id,
   revision:{kind:'current-published'},layout:{kind:'web'}},
 ]);
});

test('physical design manifest uses exact immutable revision, verified page count and trim only',()=>{
 const revision={version:'existing-immutable',schemaVersion:1,pageCount:2,width:120.25,height:180,customerPhone:'private',text:'private'};
 assert.deepEqual(printDesignManifest({id,slug:'existing-product',revision}),{
  version:1,reference:'print:'+id,renderer:'print-template',href:'/products/existing-product',
  revision:{kind:'immutable',id:'existing-immutable',schemaVersion:1},
  layout:{kind:'paged',pageCount:2,trimMm:{width:120.25,height:180}},
 });
 assert.equal(printDesignManifest({id,slug:'/not-a-product-link',revision}).href,'/products/'+id);
 for(const invalid of [null,{...revision,version:'/'},{...revision,width:Infinity},{...revision,height:9},
  {...revision,pageCount:0},{...revision,schemaVersion:2}]){
   assert.equal(printDesignManifest({id,revision:invalid}),null);
 }
});
