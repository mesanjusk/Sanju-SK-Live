export function productQuoteMessage({title,id,image,url,price,variant}){
 const selected=variant&&typeof variant.code==='string'&&/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(variant.code);
 const name=typeof variant?.name==='string'?variant.name.replace(/[\r\n]+/g,' ').trim().slice(0,100):'';
 return 'Hi SANJU SK Digital, please quote for *'+title+'*\n' +
  'Design ID: '+id+'\n' +
  (selected?'Requested option: '+variant.code+(name?' · '+name:'')+'\n':
    (price!==null?'Indicative unit price: ₹'+price+'\n':'')) +
  (image?'Design photo: '+image+'\n':'') +
  'Design link: '+url;
}
