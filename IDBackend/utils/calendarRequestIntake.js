const objectId=/^[a-f0-9]{24}$/i;
const requestRef=/^SK-[A-F0-9]{8}$/;
const slabCode=/^[a-zA-Z0-9_-]{1,80}$/;
const positiveInteger=(value,max)=>Number.isSafeInteger(value)&&value>0&&value<=max;
const wholeQuantity=value=>positiveInteger(value,100000);
const rupees=value=>positiveInteger(value,10000000);
const invalid=reason=>({valid:false,reason});
function id(value){
  const raw=typeof value==='string'?value:
    value?._bsontype==='ObjectId'&&typeof value.toHexString==='function'?value.toHexString():null;
  return typeof raw==='string'&&objectId.test(raw)?raw.toLowerCase():null;
}

// Recognizes a request snapshot written by Calendar, not a confirmed sale.
// This pure preflight is not wired to a route and never generates an order.
export function inspectCalendarRequest(row){
  if(!row||typeof row!=='object'||Array.isArray(row))return invalid('invalid_record');
  const sourceId=id(row._id);
  if(!sourceId||!id(row.centreId)||typeof row.ref!=='string'||!requestRef.test(row.ref)||
     !(row.createdAt instanceof Date)||!Number.isFinite(row.createdAt.valueOf()))
    return invalid('invalid_native_provenance');
  if(row.status!=='requested')return invalid('unsupported_native_status');

  const calendar=['table','wall'].includes(row.type);
  const nativeProductId=row.type==='product'?id(row.productId):null;
  if((calendar&&!['3','6'].includes(row.format))||(!calendar&&!nativeProductId))
    return invalid('invalid_native_product');
  if(!Array.isArray(row.items)||row.items.length<1||row.items.length>(calendar?26:1))
    return invalid('invalid_native_packages');
  if(calendar&&(!row.details||typeof row.details!=='object'||!Array.isArray(row.details.schools)))
    return invalid('missing_native_school_snapshot');

  const targets=new Set(), perUnits=new Set();
  let quantity=0,totalRupees=0, allUnitPricesExact=true;
  for(const line of row.items){
    if(!line||!wholeQuantity(line.qty)||!rupees(line.price)||targets.has(line.target))
      return invalid('invalid_native_packages');
    if(calendar){
      if(typeof line.target!=='string'||(line.target!=='centre'&&
        (!/^(?:[0-9]|1[0-9]|2[0-4])$/.test(line.target)||!row.details.schools[Number(line.target)]))||
        typeof line.slabId!=='string'||!slabCode.test(line.slabId))
        return invalid('invalid_native_package_target');
    }else if(line.target!=='centre'||typeof row.productName!=='string'||!row.productName.trim()||
      row.productName.length>100||line.name!==row.productName){
      return invalid('invalid_native_package_target');
    }
    targets.add(line.target);
    quantity+=line.qty;
    totalRupees+=line.price;
    if((line.price*100)%line.qty!==0)allUnitPricesExact=false;
    else perUnits.add((line.price*100)/line.qty);
  }
  // Top-level fields must match the immutable requested package math.
  // No repricing from active packages or repair of inconsistent historical data.
  if(row.qty!==quantity||row.total!==totalRupees)return invalid('inconsistent_native_totals');

  const blockers=[
    'core_listing_link_missing','core_customer_ownership_link_missing',
    'native_package_fulfilment_snapshot_not_supported','tax_and_delivery_terms_unconfirmed',
  ];
  if(!allUnitPricesExact||perUnits.size!==1)blockers.push('no_exact_uniform_unit_price');
  if(quantity>100000)blockers.push('quantity_exceeds_core_order_limit');
  if(totalRupees*100>100000000)blockers.push('amount_exceeds_core_manual_quote_limit');

  // Internal, non-PII diagnostic only. The native source ID is the immutable
  // record identity; its shorter human reference cannot deduplicate imports.
  return {valid:true,adoptable:false,blockers,snapshot:{
    source:'calendar_orders',sourceId,nativeRef:row.ref,requestedAt:row.createdAt.toISOString(),
    product:calendar?{type:row.type,format:row.format}:{type:'product',nativeProductId},
    quantity,packageCount:row.items.length,recordedPackageTotalPaise:totalRupees*100,
    currency:'INR',terms:'request_only',
  }};
}
