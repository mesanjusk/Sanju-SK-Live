import assert from 'node:assert/strict';
import test from 'node:test';
import {nativeProductDiscovery,nativeProductPage,nativeProductSearch,parseNativeProductQuery} from '../unified/catalogue-cards.mjs';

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
  assert.deepEqual(Object.keys(entry),['reference','source','nativeId','title','href','details']);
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
