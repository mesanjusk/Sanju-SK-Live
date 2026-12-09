// Additive settings on an existing Listing. Nothing here changes existing
// storefront prices or the item/slug used by old links and orders.
export class ProductMasterInputError extends Error {}
const invalid = message => { throw new ProductMasterInputError(message); };
const sku = /^[A-Z0-9][A-Z0-9_-]{0,39}$/;
const kinds = new Set(['physical','digital','hybrid']);
const safeKeys = (value, keys, label) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(label+' must be an object.');
  if (Object.keys(value).some(key => !keys.includes(key))) invalid(label+' contains unsupported fields.');
};
const text = (value, limit, label, required=false) => {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || value.trim().length > limit || (required && !value.trim())) invalid(label+' is invalid.');
  return value.trim();
};
const int = (value, limit, label, min=1) => {
  if (!Number.isSafeInteger(value) || value < min || value > limit) invalid(label+' is invalid.');
  return value;
};
function tiersOf(rows) {
  if (rows === undefined) return [];
  if (!Array.isArray(rows) || rows.length > 24) invalid('Use up to 24 pricing slabs per variant.');
  const tiers=rows.map(row=>{
    safeKeys(row,['minQty','maxQty','unitPricePaise'],'Pricing slab');
    const minQty=int(row.minQty,100000,'Minimum quantity');
    const maxQty=row.maxQty === null || row.maxQty === undefined
      ? null : int(row.maxQty,100000,'Maximum quantity',minQty);
    const unitPricePaise=int(row.unitPricePaise,100000000,'Unit price in paise');
    return {minQty,maxQty,unitPricePaise};
  }).sort((a,b)=>a.minQty-b.minQty);
  if (tiers.some((row,i)=>i>0 && (tiers[i-1].maxQty===null || tiers[i-1].maxQty>=row.minQty))) {
    invalid('Pricing slabs must not overlap.');
  }
  return tiers;
}
export function parseProductMaster(value) {
  safeKeys(value,['revision','kind','variants','showForQuotes'],'Product master');
  const revision=int(value.revision,Number.MAX_SAFE_INTEGER-1,'Revision',0);
  if (!kinds.has(value.kind)) invalid('Choose physical, digital or hybrid.');
  if (value.showForQuotes !== undefined && typeof value.showForQuotes !== 'boolean') invalid('Public quote visibility must be true or false.');
  if (value.kind === 'digital' && value.showForQuotes === true) invalid('Only physical products can offer these quote options.');
  if (!Array.isArray(value.variants) || value.variants.length > 32) invalid('Use up to 32 variants.');
  const seen = new Set();
  const variants=value.variants.map(row=>{
    safeKeys(row,['code','name','size','material','customization','active','pricing'],'Variant');
    const code=text(row.code,40,'Variant code',true).toUpperCase();
    if (!sku.test(code) || seen.has(code)) invalid('Variant codes must be unique letters, numbers, hyphens or underscores.');
    seen.add(code);
    if (row.active !== undefined && typeof row.active !== 'boolean') invalid('Variant active must be true or false.');
    return {
      code,name:text(row.name,100,'Variant name',true),size:text(row.size,80,'Size'),
      material:text(row.material,100,'Material'),customization:text(row.customization,500,'Customization'),
      active:row.active ?? true,pricing:tiersOf(row.pricing)
    };
  });
  return {revision,kind:value.kind,variants,...(value.showForQuotes===undefined?{}:{showForQuotes:value.showForQuotes})};
}

export function masterRevisionFilter(id,revision){
  return revision===0
    ? {_id:id,$or:[{productMaster:{$exists:false}},{'productMaster.revision':0}]}
    : {_id:id,'productMaster.revision':revision};
}

export function productMasterView(listing){
  return {
    productId:String(listing._id),
    revision:listing.productMaster?.revision ?? 0,
    kind:listing.productMaster?.kind ?? 'physical',
    variants:listing.productMaster?.variants ?? [],
    showForQuotes:listing.productMaster?.showForQuotes === true,
    // A separate explicit field so consumers cannot mistake planned variant
    // prices for the price used today by public checkout.
    checkoutUsesVariantPricing:false,
  };
}

export function productMasterUpdate({revision,kind,variants,showForQuotes}){
  return {
    'productMaster.revision':revision+1,
    'productMaster.kind':kind,
    'productMaster.variants':variants,
    ...(kind==='digital'||showForQuotes!==undefined
      ? {'productMaster.showForQuotes':kind==='digital'?false:showForQuotes}
      : {}),
  };
}

export function publicQuoteOptions(listing){
  const master=listing?.productMaster;
  if(listing?.active===false||listing?.published===false||master?.showForQuotes!==true||
    !['physical','hybrid'].includes(master.kind)||!Array.isArray(master.variants))return [];
  const seen=new Set();
  const field=(value,n)=>typeof value==='string'?value.replace(/[\r\n]+/g,' ').trim().slice(0,n):'';
  return master.variants.slice(0,32).flatMap(row=>{
    const name=field(row?.name,100);
    if(row?.active!==true||!sku.test(row.code||'')||typeof row.code!=='string'||seen.has(row.code)||!name)return [];
    seen.add(row.code);
    return [{code:row.code,name,size:field(row.size,80),material:field(row.material,100)}];
  });
}
