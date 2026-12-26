import assert from 'node:assert/strict';
import test from 'node:test';
import {inspectCalendarRequest} from '../utils/calendarRequestIntake.js';

const sourceId='abcdef0123456789abcdef01',centreId='abcdef0123456789abcdef02';
const productId='abcdef0123456789abcdef03';
const calendar=()=>({_id:sourceId,centreId,ref:'SK-1234ABCD',status:'requested',
  type:'wall',format:'6',createdAt:new Date('2026-12-09T00:00:00Z'),
  centreName:'sample centre not returned',phone:'9876543210',
  details:{schools:[{name:'school contact not returned'}],privateLogo:'not returned'},
  items:[{target:'centre',name:'sample centre',slabId:'wall-200',qty:200,price:2500},
    {target:'0',name:'sample school',slabId:'wall-400',qty:400,price:4800}],
  qty:600,total:7300});
const centreProduct=()=>({...calendar(),type:'product',format:undefined,productId,productName:'Sample bundle',
  items:[{target:'centre',name:'Sample bundle',qty:3,price:100}],qty:3,total:100});

test('multi-school Calendar packages validate exact recorded totals but cannot become a core order',()=>{
  const row=calendar(),before=structuredClone(row);
  const x=inspectCalendarRequest(row);
  assert.equal(x.valid,true);
  assert.equal(x.adoptable,false);
  assert.deepEqual(x.snapshot,{
    source:'calendar_orders',sourceId,nativeRef:'SK-1234ABCD',requestedAt:'2026-12-09T00:00:00.000Z',
    product:{type:'wall',format:'6'},quantity:600,packageCount:2,recordedPackageTotalPaise:730000,
    currency:'INR',terms:'request_only',
  });
  assert.ok(x.blockers.includes('core_listing_link_missing'));
  assert.ok(x.blockers.includes('core_customer_ownership_link_missing'));
  assert.ok(x.blockers.includes('tax_and_delivery_terms_unconfirmed'));
  assert.ok(x.blockers.includes('no_exact_uniform_unit_price'));
  assert.deepEqual(row,before);
});
test('centre products keep their own collection identity and no implied rounding or final payment',()=>{
  const x=inspectCalendarRequest(centreProduct());
  assert.equal(x.valid,true);
  assert.equal(x.adoptable,false);
  assert.deepEqual(x.snapshot.product,{type:'product',nativeProductId:productId});
  assert.equal(x.snapshot.recordedPackageTotalPaise,10000);
  assert.ok(x.blockers.includes('no_exact_uniform_unit_price'));
  for(const key of ['listing','phone','centreId','customer','order','paidAt','unitPrice','amountPaise'])
    assert.equal(key in x.snapshot,false);
});
test('guessed money, changed quantities and unsupported statuses cannot validate',()=>{
  for(const change of [{qty:601},{total:0},{total:'7300'},{items:[]},
    {status:'confirmed'},{format:'8'},{_id:'SK-1234ABCD'},{centreId:'incomplete'},
    {details:undefined},{createdAt:'2026-12-09T00:00:00Z'}]){
    const invalid=inspectCalendarRequest({...calendar(),...change});
    assert.equal(invalid.valid,false);
    assert.equal('snapshot' in invalid,false);
  }
  const fractional=calendar();fractional.items[0].price=2500.1;
  assert.equal(inspectCalendarRequest(fractional).valid,false);
});
test('malformed school targets, duplicate selections and missing product references fail closed',()=>{
  const row=calendar();
  row.items[1].target='25';
  assert.equal(inspectCalendarRequest(row).reason,'invalid_native_package_target');
  row.items[1].target='centre';
  assert.equal(inspectCalendarRequest(row).reason,'invalid_native_packages');
  assert.equal(inspectCalendarRequest({...centreProduct(),productId:undefined}).reason,'invalid_native_product');
  assert.equal(inspectCalendarRequest({...centreProduct(),productName:'Renamed without a matching snapshot'}).reason,
    'invalid_native_package_target');
});
test('Mongo ObjectId provenance is supported and native package sizes may exceed core limits',()=>{
  const row=calendar();
  row._id={_bsontype:'ObjectId',toHexString:()=>sourceId.toUpperCase()};
  row.items[0].qty=row.items[1].qty=100000;
  row.items[0].price=row.items[1].price=10000000;
  row.qty=200000;row.total=20000000;
  const x=inspectCalendarRequest(row);
  assert.equal(x.valid,true);
  assert.equal(x.snapshot.sourceId,sourceId);
  assert.ok(x.blockers.includes('quantity_exceeds_core_order_limit'));
  assert.ok(x.blockers.includes('amount_exceeds_core_manual_quote_limit'));
});
