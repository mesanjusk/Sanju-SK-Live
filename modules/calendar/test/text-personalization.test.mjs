import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarCustomerTextUpdate,calendarEnquirySection,calendarTextAppearance,normalizeCalendarText,publicCalendarReview} from '../lib/text-personalization.mjs';
import {normalizeDetails} from '../lib/calendar.mjs';
import {schoolRuns} from '../lib/print.mjs';

test('only allowlisted header/footer presets can affect canvas text',()=>{
 const input={header:{colour:'navy',style:'bold-italic',fontSize:'150px'},footer:{colour:'url(https://invalid)',style:'position:absolute'},artwork:{style:'bold'}};
 assert.deepEqual(normalizeCalendarText(input),{header:{colour:'navy',style:'bold-italic'},footer:{colour:'default',style:'default'}});
 assert.deepEqual(calendarTextAppearance(input,'header'),{color:'#172554',fontWeight:700,fontStyle:'italic'});
 assert.deepEqual(calendarTextAppearance(input,'footer'),{});
 assert.deepEqual(calendarTextAppearance({footer:{colour:'gold',style:'italic'}},'footer'),{color:'#ffcf1d',fontStyle:'italic',fontWeight:400});
});

test('customer text save/reset only write known dotted fields and leave logos, artwork and admin metadata intact',()=>{
 const now=new Date(2027,0,1),textStyles={header:{colour:'navy',style:'italics'}};
 const change=calendarCustomerTextUpdate('wall',{centerName:'Demo',schools:[{name:'Demo school'}],logo:'data:image/png;base64,AAAA',
  logoAssetId:'client-invented',logoChange:null,geometry:{x:10},textStyles},{now});
 assert.deepEqual(change,{$set:{
  'wallDetails.centerName':'Demo','wallDetails.schools':[{name:'Demo school'}],
  'wallDetails.textStyles':{header:{colour:'navy',style:'default'},footer:{colour:'default',style:'default'}},wallUpdatedAt:now,
 }});
 const reset=calendarCustomerTextUpdate('table',{}, {reset:true}).$unset;
 assert.equal(reset['details.textStyles'],'');
 assert.equal(reset.updatedAt,'');
 assert.ok(!Object.keys(reset).some(path=>path.includes('logo')||path==='details'||path.startsWith('wall')));
});

test('saved centre typography survives print school variations and does not alter design or order information',()=>{
 const d=normalizeDetails({centerName:'Demo Centre',footerMode:'school',schools:[{name:'First school'},{name:'Second school'}],
  textStyles:{header:{colour:'navy',style:'italic'},footer:{colour:'gold',style:'bold'}}});
 const entries=schoolRuns([{id:'synthetic-centre',name:'Demo Centre',details:d}]);
 assert.equal(entries.length,2);
 for(const [i,entry] of entries.entries()){
  assert.equal(entry.details.schoolSelection,String(i));
  assert.deepEqual(entry.details.textStyles,d.textStyles);
 }
});

test('guest WhatsApp draft includes only supplied text and selected style labels',()=>{
 const textStyles={header:{colour:'maroon',style:'bold'},footer:{colour:'gold',style:'italic'}};
 assert.deepEqual(calendarEnquirySection({name:'Demo\nCentre',address:' Demo address ',phone:'',token:'fake-access-token'},textStyles,'header'),
  ['Header: Demo Centre · Demo address','Header text colour: Maroon, text style: Bold']);
 assert.deepEqual(calendarEnquirySection({},textStyles,'footer'),[]);
 assert.deepEqual(calendarEnquirySection({name:'Example'},undefined,'footer'),['Footer: Example']);
});

test('public Calendar review shows the exact WhatsApp draft without an order or artwork reference',()=>{
 const details={Header:{name:'Synthetic\nSchool',address:'Example road',token:'fixture-secret'},Footer:{name:'Example footer',artwork:'https://secret.invalid'}};
 const textStyles=normalizeCalendarText({header:{colour:'navy',style:'bold'},footer:{colour:'javascript:alert(1)'}});
 const payload={design:'Table calendar · 6-page',year:2027,selected:{qty:19,price:1999},details,textStyles};
 const review=publicCalendarReview(payload);
 assert.deepEqual(review.package,{qty:19,priceLabel:'₹1,999'});
 assert.deepEqual(review.message.split('\n'),[
  'Hi SK Digital, I would like to order a personalised calendar.',
  'Table calendar · 6-page · 2027',
  'Quantity: 19 pcs · Package price: ₹1,999',
  'Header: Synthetic School · Example road',
  'Header text colour: Navy, text style: Bold',
  'Footer: Example footer',
 ]);
 assert.equal(new URL('https://example.test/?text='+encodeURIComponent(review.message)).searchParams.get('text'),review.message);
 assert.equal(publicCalendarReview({...payload,selected:null}).package,null);
 assert.match(publicCalendarReview({...payload,selected:null}).message,/Please send quantity and pricing options/);
 const edited=publicCalendarReview({...payload,details:{...details,Header:{name:'Changed text'}},selected:{qty:25,price:2499}});
 assert.match(edited.message,/25 pcs/);
 assert.match(edited.message,/Changed text/);
 assert.match(review.message,/19 pcs/);
 assert.doesNotMatch(review.message,/secret|artwork|Order reference/);
});
