export function whatsappLink(phone,name,url){
  let number=String(phone??'').replace(/\D/g,'');
  if(number.length===10)number='91'+number;
  if(!/^[1-9]\d{7,14}$/.test(number))throw new Error('Invalid WhatsApp number');
  const message=['Dear '+name+',','Please personalise your SK Calendar by adding your centre logo, centre details and optional school details.','Open your private link:',url,'No password is required. Please keep this link private.','Thank you, SK Digital'].join('\n\n');
  return 'https://wa.me/'+number+'?text='+encodeURIComponent(message);
}
