import test from 'node:test';
import assert from 'node:assert/strict';
import {fromPaise,masterDraftPayload,toPaise} from './productMasterEditor.mjs';

test('rupees to paise uses exact decimal digits and forbids rounding',()=>{
 assert.equal(toPaise(' 12.10 '),1210);
 assert.equal(toPaise('0.01'),1);
 assert.equal(toPaise('1000000'),100000000);
 assert.equal(fromPaise(1210),'12.10');
 for(const amount of ['.123','1.257','1000000.01','1e2','1,000','0','','-1'])
  assert.throws(()=>toPaise(amount));
});
const draft=()=>{
 const variant={key:8,code:' ivory-a5 ',name:' Ivory A5 ',size:' A5 ',material:' 350 GSM ',customization:' Foil ',active:true,
  pricing:[{key:4,minQty:'10',maxQty:'',rupees:'12.10'},{key:7,minQty:'1',maxQty:'9',rupees:'15'}]};
 return {revision:4,kind:'physical',variants:[variant],price:99,slug:'ignore-this'};
};
test('serialization excludes UI keys and base price fields and sorts bounded slabs',()=>{
 assert.deepEqual(masterDraftPayload(draft()),{revision:4,kind:'physical',variants:[
  {code:'IVORY-A5',name:'Ivory A5',size:'A5',material:'350 GSM',customization:'Foil',active:true,
   pricing:[{minQty:1,maxQty:9,unitPricePaise:1500},{minQty:10,maxQty:null,unitPricePaise:1210}]}]});
});
test('disallows overlapping ranges, decimals for quantity and duplicate normalized codes',()=>{
 const make=override=>{const data=draft();Object.assign(data.variants[0].pricing[1],override);return data;};
 assert.throws(()=>masterDraftPayload(make({maxQty:'10'})),/overlapping/);
 assert.throws(()=>masterDraftPayload(make({minQty:'1.5'})),/whole number/);
 const data=draft();data.variants.push({...data.variants[0],code:'ivory-A5'});
 assert.throws(()=>masterDraftPayload(data),/unique code/);
});

test('quote visibility is included only when explicitly configured',()=>{
 const data=draft();
 assert.equal(Object.hasOwn(masterDraftPayload(data),'showForQuotes'),false);
 assert.equal(masterDraftPayload({...data,showForQuotes:true}).showForQuotes,true);
 assert.equal(masterDraftPayload({...data,showForQuotes:false}).showForQuotes,false);
});
