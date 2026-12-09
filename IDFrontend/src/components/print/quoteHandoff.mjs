const validRef=value=>typeof value==='string'&&/^[a-f0-9]{24}$/i.test(value);

export function orderQuoteWhatsApp({reference,productId,quantity}){
  if(!validRef(reference)||!validRef(productId)||!Number.isSafeInteger(quantity)||quantity<1||quantity>100000)
    throw Error('Quote reference is not ready.');
  const text=[
    'Hi SANJU SK Digital, please review my saved quote request.',
    'Order reference: '+reference,
    'Product: https://www.sanjusk.in/products/'+productId,
    'Quantity: '+quantity,
    'Please confirm pricing, artwork and delivery.',
  ].join('\n');
  return 'https://wa.me/919372333633?text='+encodeURIComponent(text);
}

// Only in-memory; contact and editable values are not written to browser
// storage. Cookies never become readable by the frontend.
export function getBrowserQuoteAttempt(previous,input,newId=()=>globalThis.crypto.randomUUID()){
  const fingerprint=JSON.stringify(input);
  if(previous?.legacy&&previous.uncertain)
    throw Error('This save may already have reached the studio. Please ask the studio to check before submitting again.');
  if(previous?.fingerprint===fingerprint)return previous;
  if(previous?.uncertain)
    throw Error('The first save may already have reached the studio. Restore the submitted details and retry before starting another request.');
  return {fingerprint,requestId:newId(),scope:null,uncertain:false};
}
