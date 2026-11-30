export const defaultPrices=[{id:'table-9',type:'table',qty:9,price:999},{id:'table-19',type:'table',qty:19,price:1999},{id:'table-25',type:'table',qty:25,price:2499},{id:'wall-200',type:'wall',qty:200,price:2500},{id:'wall-300',type:'wall',qty:300,price:3700},{id:'wall-400',type:'wall',qty:400,price:4800}];
export function quoteOrder(prices,type,lines,details){
 if(!Array.isArray(lines)||!lines.length||lines.length>26)throw Error('Choose at least one package.');
 const seen=new Set();
 const items=lines.map(line=>{
  const target=line?.target;
  if(typeof target!=='string'||seen.has(target))throw Error('Invalid or duplicate school selection.');seen.add(target);
  const index=Number(target);
  if(target!=='centre'&&(!/^\d+$/.test(target)||String(index)!==target||!details.schools?.[index]))throw Error('School no longer exists. Refresh details.');
  const slab=prices.find(p=>p.id===line.slabId&&p.type===type);
  if(!slab)throw Error('Price package changed. Refresh and select again.');
  if(Number(line.expectedPrice)!==slab.price||Number(line.expectedQty)!==slab.qty)throw Error('Price package changed. Refresh and select again.');
  const school=target==='centre'?(details.translations?.[details.headerLanguage]?.centerName||details.centerName):(details.schools[index].translations?.[details.footerLanguage]?.name||details.schools[index].name);
  return {target,name:school,slabId:slab.id,qty:slab.qty,price:slab.price};
 });
 return {items,qty:items.reduce((a,b)=>a+b.qty,0),total:items.reduce((a,b)=>a+b.price,0)};
}
export function orderMessage(o){return ['Hello SK Digital, I would like to order a personalised '+(o.type==='wall'?'Wall':'Table')+' Calendar.','Format: '+(o.format||'6')+'-page front & back','Order reference: '+o.ref,'Centre: '+o.centreName,...o.items.map(i=>i.name+' — '+i.qty+' pcs — Rs. '+i.price),'Total: '+o.qty+' pcs | Rs. '+o.total,'Please confirm my order and payment/delivery details.'].join('\n');}

// A fresh editor always starts with one lowest-quantity package, not an empty cart.
export function initialCart(prices,details={}){const first=[...prices].sort((a,b)=>a.qty-b.qty||a.price-b.price)[0];if(!first)return {};const i=Number(details.schoolSelection);const target=details.footerMode==='school'&&details.schoolSelection!=='all'&&Number.isInteger(i)&&i>=0&&details.schools?.[i]?String(i):'centre';return {[target]:first.id};}
