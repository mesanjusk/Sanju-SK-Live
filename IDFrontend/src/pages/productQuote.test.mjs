import test from 'node:test';
import assert from 'node:assert/strict';
import {productQuoteMessage} from './productQuote.mjs';

const input={title:'Linen design',id:'existing-id',image:'https://example.com/cover.jpg',
 url:'https://www.sanjusk.in/product/linen',price:14.5};
test('existing orders have the same legacy quote exactly',()=>{
 assert.equal(productQuoteMessage(input),
  'Hi SANJU SK Digital, please quote for *Linen design*\nDesign ID: existing-id\nIndicative unit price: ₹14.5\nDesign photo: https://example.com/cover.jpg\nDesign link: https://www.sanjusk.in/product/linen');
});
test('variant quote uses stable code and original link but never implies legacy or internal price',()=>{
 const message=productQuoteMessage({...input,variant:{code:'LINEN-A5',name:'Linen A5\nextra',price:500}});
 assert.match(message,/Requested option: LINEN-A5 · Linen A5 extra\n/);
 assert.match(message,/Design ID: existing-id/);
 assert.equal(message.endsWith(input.url),true);
 assert.doesNotMatch(message,/Indicative|14.5|500/);
});
test('invalid option codes do not introduce a variant into the quote',()=>{
 assert.equal(productQuoteMessage({...input,variant:{code:'bad code',name:'Bad'}}),productQuoteMessage(input));
});
