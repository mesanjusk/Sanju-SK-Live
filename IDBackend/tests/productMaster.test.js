import assert from 'node:assert/strict';
import test from 'node:test';
import {masterRevisionFilter,parseProductMaster,productMasterView,ProductMasterInputError} from '../utils/productMaster.js';

const source=()=>{
 const variants=[{code:' Ivory-l ',name:' Ivory A5 ',size:'A5',material:'350 GSM',customization:'Foil available',
  pricing:[{minQty:20,unitPricePaise:1200},{minQty:1,maxQty:19,unitPricePaise:1500}]}];
 return {revision:0,kind:'physical',variants};
};

test('normalizes bounded product master variants and exact integer paise slabs',()=>{
 assert.deepEqual(parseProductMaster(source()),{revision:0,kind:'physical',variants:[
  {code:'IVORY-L',name:'Ivory A5',size:'A5',material:'350 GSM',customization:'Foil available',active:true,
   pricing:[{minQty:1,maxQty:19,unitPricePaise:1500},{minQty:20,maxQty:null,unitPricePaise:1200}]}]});
});
test('rejects invalid kinds, unknown fields, version coercion and unexpected product writes',()=>{
 for(const body of [
  {...source(),revision:'0'},{...source(),kind:'order'},{...source(),slug:'replacement'},
  {...source(),variants:[{...source().variants[0],imageUrl:'https://example.com'}]},
  JSON.parse('{"revision":0,"kind":"physical","variants":[],"__proto__":{}}'),
  {...source(),variants:Array.from({length:33},()=>source().variants[0])},
 ])assert.throws(()=>parseProductMaster(body),ProductMasterInputError);
});
test('rejects duplicate codes, overlapped slabs, fractional paise and invalid limits',()=>{
 for(const body of [
  {...source(),variants:[source().variants[0],{...source().variants[0],code:'ivory-L'}]},
  ...[
   [{minQty:10,unitPricePaise:100},{minQty:12,unitPricePaise:20}],
   [{minQty:1,maxQty:20,unitPricePaise:100},{minQty:20,unitPricePaise:100}],
   [{minQty:3,maxQty:2,unitPricePaise:1500}],
   [{minQty:1,unitPricePaise:10.5}],
   [{minQty:100001,unitPricePaise:500}],
   [{minQty:1,unitPricePaise:Infinity}],
  ].map(pricing=>({...source(),variants:[{...source().variants[0],pricing}]})),
 ])assert.throws(()=>parseProductMaster(body),ProductMasterInputError);
});
test('leaves unpublished master absent operationally and protects stale updates',()=>{
 const existing={_id:'existing',slug:'not-changed',price:450,published:false};
 assert.deepEqual(productMasterView(existing),{
  productId:'existing',revision:0,kind:'physical',variants:[],checkoutUsesVariantPricing:false,
 });
 assert.equal(existing.price,450);
 assert.equal(existing.slug,'not-changed');
 assert.deepEqual(masterRevisionFilter('existing',0),{_id:'existing',$or:[
  {productMaster:{$exists:false}},{'productMaster.revision':0}]});
 assert.deepEqual(masterRevisionFilter('existing',7),{_id:'existing','productMaster.revision':7});
});
