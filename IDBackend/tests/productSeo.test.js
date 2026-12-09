import test from 'node:test';
import assert from 'node:assert/strict';
import {slugify,slugForListing,listingPath,withSeoSlug,listingSearchIndexable,parseSearchVisibilityUpdate,searchIndexFilter,searchVisibilityExpectation} from '../utils/productSeo.js';
test('stable slugs are unique for otherwise identical titles',()=>{
 const a=slugForListing('Royal Gold Laser-Cut Wedding Card','507f1f77bcf86cd799439011');
 const b=slugForListing('Royal Gold Laser-Cut Wedding Card','507f1f77bcf86cd799439012');
 assert.match(a,/^royal-gold-laser-cut-wedding-card-/);
 assert.notEqual(a,b);
 assert.equal(a,slugForListing('Royal Gold Laser-Cut Wedding Card','507f1f77bcf86cd799439011'));
});
test('legacy records get a deterministic fallback link',()=>{
 const p=withSeoSlug({_id:'507f1f77bcf86cd799439011',title:'3D LED & Acrylic Signs'});
 assert.match(listingPath(p),/^\/products\/3d-led-acrylic-signs-[a-f0-9]{12}$/);
 assert.equal(slugify('  Custom   Printing !! '),'custom-printing');
});


test('search visibility defaults to indexing for legacy products and is separate from publication',()=>{
 for(const record of [{},{searchIndexable:true},{searchIndexable:null},{active:false},{published:false}]){
  assert.equal(listingSearchIndexable(record),true);
 }
 const product={_id:'507f1f77bcf86cd799439011',slug:'existing-link',price:199,published:true,searchIndexable:false};
 assert.equal(listingSearchIndexable(product),false);
 assert.equal(listingPath(product),'/products/existing-link');
 assert.equal(product.price,199);
 assert.equal(product.published,true);
});
test('operators can set only a valid changed index setting and must compare the previous value',()=>{
 assert.deepEqual(parseSearchVisibilityUpdate({expected:true,indexable:false}),{expected:true,indexable:false});
 assert.deepEqual(parseSearchVisibilityUpdate({expected:false,indexable:true}),{expected:false,indexable:true});
 for(const value of [{indexable:false},{expected:true,indexable:'false'},{expected:true,indexable:true},
  {expected:false,indexable:true,slug:'overwrite'},{expected:false,indexable:true,price:0},[],null]){
  assert.equal(parseSearchVisibilityUpdate(value),null);
 }
 assert.deepEqual(searchIndexFilter(),{searchIndexable:{$ne:false}});
 assert.deepEqual(searchVisibilityExpectation(true),searchIndexFilter());
 assert.deepEqual(searchVisibilityExpectation(false),{searchIndexable:false});
});
