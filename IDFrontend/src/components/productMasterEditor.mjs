const whole=(raw,min,max,label)=>{
 const value=String(raw).trim();
 if(!/^\d+$/.test(value))throw new Error(label+' must be a whole number.');
 const number=Number(value);
 if(!Number.isSafeInteger(number)||number<min||number>max)throw new Error(label+' must be between '+min+' and '+max+'.');
 return number;
};

export function toPaise(raw){
 const match=String(raw).trim().match(/^(\d+)(?:\.(\d{1,2}))?$/);
 if(!match)throw new Error('Enter a rupee amount with up to two decimal places.');
 const amount=Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));
 if(!Number.isSafeInteger(amount)||amount<1||amount>100000000)throw new Error('Unit price must be from ₹0.01 to ₹10,00,000.');
 return amount;
}

export function fromPaise(amount){
 return Number.isInteger(amount)&&amount>0?(amount/100).toFixed(2):'';
}

export function masterDraftPayload({revision,kind,variants,showForQuotes}){
 const codes=new Set();
 return {
  revision,kind,...(typeof showForQuotes==='boolean'?{showForQuotes}:{}),
  variants:variants.map((row,index)=>{
   const label='Variant '+(index+1);
   const code=row.code.trim().toUpperCase(),name=row.name.trim();
   if(!/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(code)||codes.has(code))throw new Error(label+' needs a unique code using letters, numbers, hyphens or underscores.');
   codes.add(code);
   if(!name)throw new Error(label+' needs a name.');
   const pricing=row.pricing.map((tier,tierIndex)=>{
    const prefix=label+', slab '+(tierIndex+1)+': ';
    try{
     const minQty=whole(tier.minQty,1,100000,'Minimum quantity');
     const maxQty=String(tier.maxQty).trim()===''?null:whole(tier.maxQty,minQty,100000,'Maximum quantity');
     return {minQty,maxQty,unitPricePaise:toPaise(tier.rupees)};
    }catch(error){throw new Error(prefix+error.message);}
   }).sort((a,b)=>a.minQty-b.minQty);
   if(pricing.some((tier,i)=>i>0&&(pricing[i-1].maxQty===null||tier.minQty<=pricing[i-1].maxQty)))throw new Error(label+' has overlapping pricing slabs.');
   return {code,name,size:row.size.trim(),material:row.material.trim(),customization:row.customization.trim(),active:row.active,pricing};
  })
 };
}
