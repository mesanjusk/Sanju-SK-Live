import {NextResponse} from 'next/server';
import {ObjectId} from 'mongodb';
import {trustedStoreOrigin,verifyCalendarSession,loginCalendarAccount} from '../../../lib/shared-admin.mjs';
import {readImportSheet} from '../../../lib/import-sheet.mjs';
import sharp from 'sharp';
import {storeCalendarMedia,loadCalendarMedia,legacyBytes} from '../../../lib/cloud-media.mjs';
import {defaultPrices,quoteOrder,orderMessage} from '../../../lib/orders.mjs';
import {randomUUID} from 'node:crypto';
import {validateProduct,productQuote} from '../../../lib/products.mjs';
import {formatOf,sideLabels,designKey,formatKeys,artworkId,validSlot,artworkKeys,availableFormats} from '../../../lib/formats.mjs';

import {centers,database,customer,linkToken,adminCookie,isAdmin,equal,publicOrigin,year} from '../../../lib/server.mjs';
import {emptyDetails,normalizeDetails,MAX_SCHOOLS,MAX_HEADERS,calendarType,languageOf} from '../../../lib/calendar.mjs';
import {calendarCustomerTextUpdate} from '../../../lib/text-personalization.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
const fail=(error,status=400)=>reply({error},status);
const clean=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
const phone=v=>{let n=String(v??'').replace(/\D/g,'');if(n.length===10)n='91'+n;return /^[1-9]\d{7,14}$/.test(n)?n:''};
const baseline=source=>({...emptyDetails,centerName:source.name,address:source.address,phone:source.phone});
function details(doc,type='table'){return normalizeDetails({...baseline(doc.source),...((type==='wall'?doc.wallDetails:doc.details)||{})})}
async function renderDetails(doc,type='table'){
 const d=details(doc,type);
 if(d.logoAssetId){const db=await database(),role='logo-'+type;const bytes=await loadCalendarMedia(db,d.logoAssetId,String(doc._id),role);const asset=await db.collection('assets').findOne({_id:d.logoAssetId,scope:String(doc._id),role},{projection:{format:1}});d.logo='data:image/'+(asset?.format==='jpg'?'jpeg':asset?.format||'png')+';base64,'+bytes.toString('base64');}
 // The browser receives only authorized bytes; an asset ID is not an authorization credential.
 delete d.logoAssetId;return d;
}
async function storeDetailsLogo(doc,type,d){
 if(!d.logo)return d;
 const match=/^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(d.logo);
 if(!match)throw Error('Invalid logo');
 const bytes=Buffer.from(match[2],'base64'),meta=await sharp(bytes,{limitInputPixels:10000000}).metadata();
 if(meta.format!==match[1]||!meta.width||!meta.height||meta.pages>1)throw Error('Invalid logo');
 const db=await database(),role='logo-'+type,scope=String(doc._id),previous=details(doc,type).logoAssetId;
 const checksum=(await import('node:crypto')).createHash('sha256').update(bytes).digest('hex');
 const same=previous&&await db.collection('assets').findOne({_id:previous,scope,role,checksum,status:'active',visibility:'private',source:'calendar'},{projection:{_id:1}});
 d.logoAssetId=same?previous:await storeCalendarMedia(db,bytes,match[1],scope,role);d.logo='';return d;
}
function cleanTranslations(v,fields){const out={};for(const lang of ['hi','mr']){const row={};for(const [key,max] of Object.entries(fields)){const value=clean(v?.[lang]?.[key],max);if(value)row[key]=value}if(Object.keys(row).length)out[lang]=row}return out}
const translationAttempts=new Map();
const productsCollection=async()=> (await database()).collection('calendar_products');
const productView=p=>({id:String(p._id),name:p.name,description:p.description,externalUrl:p.externalUrl||'',packages:p.packages,visible:p.visible,hasImage:!!p.hasImage});
const pricesCollection=async()=> (await database()).collection('calendar_settings');
async function getPrices(){const c=await pricesCollection();return (await c.findOne({_id:'prices'}))?.items ?? defaultPrices;}
async function publishedFormats(){const saved=(await (await pricesCollection()).findOne({_id:'formats'}))?.published||{};return Object.fromEntries(formatKeys.map(key=>[key,saved[key]!==false]))}
async function visibleFormats(id){const published=await publishedFormats();const centre=await (await centers()).findOne({_id:new ObjectId(id)},{projection:{hiddenFormats:1}});if(!centre)return [];return availableFormats(published,centre.hiddenFormats||{})}
async function isVisible(id,type,format){return (await visibleFormats(id)).some(x=>x.type===type&&x.format===format)}

function validated(body){
 if(!body||typeof body!=='object'||Array.isArray(body))throw Error('Invalid details.');
 const d={...emptyDetails};
 for(const [key,max] of Object.entries({centerName:100,address:180,phone:60}))d[key]=clean(body[key],max);
 if(!d.centerName)throw Error('Centre name is required.');
 d.language=languageOf(body.language);d.headerLanguage=languageOf(body.headerLanguage??body.language);d.footerLanguage=languageOf(body.footerLanguage??body.language);d.translations=cleanTranslations(body.translations,{centerName:140,address:240});
 d.footerMode=['school','blank'].includes(body.footerMode)?body.footerMode:'center';
 const input=normalizeDetails(body);
 d.headerMode=['custom','blank'].includes(body.headerMode)?body.headerMode:'center';
 if(Array.isArray(body.headers)&&body.headers.length>MAX_HEADERS)throw Error('A maximum of '+MAX_HEADERS+' header entries can be saved.');
 d.headers=input.headers.map(h=>({name:clean(h.name,140),address:clean(h.address,180),phone:clean(h.phone,60),translations:cleanTranslations(h.translations,{name:140,address:240})}));
 for(const h of d.headers){h.name=h.name||h.translations[d.language]?.name||h.translations.hi?.name||h.translations.mr?.name||'';h.address=h.address||h.translations[d.language]?.address||h.translations.hi?.address||h.translations.mr?.address||''}
 if(d.headers.some(h=>!h.name))throw Error('Enter a name for every header entry or remove empty entries.');
 d.headerSelection=input.headerSelection;
 if(d.headerMode==='custom'&&!d.headers.length)throw Error('Add a header entry or select a different header option.');
 if(Array.isArray(body.schools)&&body.schools.length>MAX_SCHOOLS)throw Error('A maximum of '+MAX_SCHOOLS+' schools can be saved.');
 d.schools=input.schools.map(s=>({name:clean(s.name,140),address:clean(s.address,180),phone:clean(s.phone,60),translations:cleanTranslations(s.translations,{name:140,address:240})}));
 for(const s of d.schools){s.name=s.name||s.translations[d.language]?.name||s.translations.hi?.name||s.translations.mr?.name||'';s.address=s.address||s.translations[d.language]?.address||s.translations.hi?.address||s.translations.mr?.address||''}
 if(d.schools.some(s=>!s.name))throw Error('Enter a name for every school or remove empty school entries.');
 d.schoolSelection=input.schoolSelection;
 if(d.footerMode==='school'&&!d.schools.length)throw Error('Add a school or select blank footer.');
 if(Object.hasOwn(body,'textStyles'))d.textStyles=body.textStyles;
 return d;
}
function rowText(cell){return String(cell?.text??'').trim()}
function header(s){return s.toLowerCase().replace(/[^a-z0-9]/g,'')}
const aliases={name:['centrename','centername','title','titlename','name','alcname','institute','institutename'],phone:['phone','phoneno','phonenumber','mobile','mobileno','mobile number','whatsapp','whatsappnumber','contactnumber','contactno'].map(header),code:['centrecode','centercode','alccode','code','id'],address:['address','centreaddress','centeraddress','adress'],taluka:['taluka','tehsil','block'],email:['email','emailid','emailaddress'],coordinator:['coordinatorname','coordinator'],area:['urbanrural','area','areatype'],llc:['llcregion','llc'],rlc:['rlcregion','rlc'],alternatePhone:['alternatephone','alternatemobile','secondaryphone'],phoneReview:['phonereview','mobilereview']};
const attempts=new Map();
const artworkCollection=async()=> (await database()).collection('calendar_artwork');
const artworkScope=id=>id==='default'||(typeof id==='string'&&/^[a-f0-9]{24}$/i.test(id));
async function artworkFor(id,month,preview,type='table',format='6',approvedOnly=false){
 const c=await artworkCollection();
 const keys=artworkKeys(id,month,type,format);
 const docs=await c.find({_id:{$in:keys},...(preview||approvedOnly?{approved:true}:{})},{projection:{mode:1,mime:1,width:1,height:1,[preview?'preview':'data']:1,[preview?'previewAssetId':'originalAssetId']:1,scope:1}}).toArray();
 const doc=keys.map(k=>docs.find(d=>d._id===k)).find(Boolean);
 if(!doc)return new NextResponse(null,{status:204,headers:{'Cache-Control':'no-store'}});
 const assetId=preview?doc.previewAssetId:doc.originalAssetId;
 const image=assetId?await loadCalendarMedia(await database(),assetId,doc.scope,preview?'preview':'original'):legacyBytes(preview?doc.preview:doc.data);
 if(!image)return new NextResponse(null,{status:204,headers:{'Cache-Control':'private, no-store'}});
 return new NextResponse(image,{headers:{'Content-Type':preview?'image/jpeg':doc.mime,'Cache-Control':'private, no-store','X-Artwork-Mode':doc.mode,'X-Artwork-Width':String(doc.width),'X-Artwork-Height':String(doc.height),'X-Content-Type-Options':'nosniff'}});
}
function validMonth(v){return v==='all'||/^(?:[0-9]|1[01])$/.test(v||'')}

function setAdminSession(res,token,expiresAt){
 const maxAge=Math.min(28800,Math.max(1,Math.floor((expiresAt-Date.now())/1000)));
 res.cookies.set('sk_admin',token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/',maxAge});return res;
}
async function handler(req,context){const {action}=await context.params;const path=action.join('/');const method=req.method;try{
 if(path==='admin/sso'&&method==='POST'){
  if(!trustedStoreOrigin(req.headers.get('origin')))return fail('Invalid sign-in origin.',403);
  if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return fail('Invalid sign-in request.',400);
  const token=(await req.formData()).get('token'),session=await verifyCalendarSession(token);
  if(!session)return fail('Calendar session expired. Sign in at sanjusk.in again.',401);
  const res=new NextResponse(null,{status:303,headers:{Location:'/admin','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  return setAdminSession(res,token,session.expiresAt);
 }
 if(method!=='GET'&&req.headers.get('x-sk-action')!=='1')return fail('Invalid request.',403);
 if(method!=='GET'&&req.headers.get('origin')&&req.headers.get('origin')!==publicOrigin(req))return fail('Invalid origin.',403);
 if(path==='admin/login'&&method==='POST'){
  const ip=(req.headers.get('x-forwarded-for')||'local').split(',').at(-1).trim(),now=Date.now();
  if(attempts.size>10000)attempts.clear();let a=attempts.get(ip);if(!a||a.until<now){a={count:0,until:now+15*60*1000};attempts.set(ip,a)}if(a.count>=10)return fail('Too many attempts. Try again later.',429);a.count++;
  const {username,password}=await req.json();
  if(!username&&process.env.CALENDAR_LEGACY_ADMIN_LOGIN==='true'&&process.env.ADMIN_PASSWORD?.length>=12&&equal(password,process.env.ADMIN_PASSWORD)){
   attempts.delete(ip);return setAdminSession(reply({ok:true}),adminCookie(),now+28800000);
  }
  const session=await loginCalendarAccount(username,password);
  if(!session)return fail('Incorrect SK admin credentials or insufficient permissions.',401);
  attempts.delete(ip);return setAdminSession(reply({ok:true}),session.token,session.expiresAt);
 }
 if(path==='customer/formats'&&method==='GET'){const doc=await customer(req.headers.get('authorization')?.replace(/^Bearer /,''));if(!doc)return fail('Invalid private link.',401);const products=await (await productsCollection()).find({visible:true},{projection:{image:0}}).sort({createdAt:1}).limit(100).toArray();return reply({formats:await visibleFormats(String(doc._id)),centreName:doc.source.name,prices:await getPrices(),products:products.map(productView)})}
 if(path==='customer/product-image'&&method==='GET'){if(!await customer(req.headers.get('authorization')?.replace(/^Bearer /,'')))return fail('Invalid private link.',401);const id=req.nextUrl.searchParams.get('id');if(!id||!ObjectId.isValid(id))return fail('Invalid product.');const p=await (await productsCollection()).findOne({_id:new ObjectId(id),visible:true},{projection:{image:1,imageAssetId:1}});if(!p)return new NextResponse(null,{status:204});const bytes=p.imageAssetId?await loadCalendarMedia(await database(),p.imageAssetId,'calendar-products','product'):legacyBytes(p.image);if(!bytes)return new NextResponse(null,{status:204});return new NextResponse(bytes,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'}})}
 if(path==='customer/product-order'&&method==='POST'){const doc=await customer(req.headers.get('authorization')?.replace(/^Bearer /,''));if(!doc)return fail('Invalid private link.',401);const body=await req.json();if(typeof body?.id!=='string'||!ObjectId.isValid(body.id))return fail('Invalid product.');const product=await (await productsCollection()).findOne({_id:new ObjectId(body.id),visible:true},{projection:{image:0}});if(!product)return fail('Product unavailable.',404);let slab;try{slab=productQuote(product,body)}catch(e){return fail(e.message,409)}const ref='SK-'+randomUUID().slice(0,8).toUpperCase();const note=clean(body.note,300);const order={ref,centreId:String(doc._id),centreName:doc.source.name,centreCode:doc.source.code||'',phone:doc.source.phone,type:'product',productId:body.id,productName:product.name,items:[{target:'centre',name:product.name,...slab}],qty:slab.qty,total:slab.price,note,createdAt:new Date(),status:'requested'};await (await database()).collection('calendar_orders').insertOne(order);return reply({ref,url:'https://wa.me/919372333633?text='+encodeURIComponent(['Hello SK Digital, I would like to order: '+product.name,'Order reference: '+ref,'Centre: '+doc.source.name,'Quantity: '+slab.qty+' pcs','Total: Rs. '+slab.price,note?'Notes: '+note:'','Please confirm my order.'].filter(Boolean).join('\n'))})}
 if(path==='customer/artwork'&&method==='GET'){const doc=await customer(req.headers.get('authorization')?.replace(/^Bearer /,''));if(!doc)return fail('Invalid private link.',401);const type=calendarType(req.nextUrl.searchParams.get('type')),format=formatOf(req.nextUrl.searchParams.get('format')),m=req.nextUrl.searchParams.get('month')||'all';if(!validSlot(m,format))return fail('Invalid side.');if(!await isVisible(String(doc._id),type,format))return fail('Design not published.',403);return await artworkFor(String(doc._id),m,true,type,format)}
 if(path==='customer/prices'&&method==='GET'){if(!await customer(req.headers.get('authorization')?.replace(/^Bearer /,'')))return fail('Invalid private link.',401);return reply({prices:await getPrices()})}
 if(path==='customer/order'&&method==='POST'){const doc=await customer(req.headers.get('authorization')?.replace(/^Bearer /,''));if(!doc)return fail('Invalid private link.',401);const body=await req.json();if(!body||!['table','wall'].includes(body.type))return fail('Invalid calendar type.');const type=body.type,format=formatOf(body.format);if(!await isVisible(String(doc._id),type,format))return fail('This design is not currently available.',409);const d=details(doc,type);let quote;try{quote=quoteOrder(await getPrices(),type,body.lines,d)}catch(e){return fail(e.message,409)}const ref='SK-'+randomUUID().slice(0,8).toUpperCase();const order={ref,centreId:String(doc._id),centreName:d.centerName,centreCode:doc.source.code||'',phone:doc.source.phone,type,format,...quote,details:d,createdAt:new Date(),status:'requested'};await (await database()).collection('calendar_orders').insertOne(order);return reply({ref,url:'https://wa.me/919372333633?text='+encodeURIComponent(orderMessage(order)),total:quote.total})}
 if(path==='customer/translate'&&method==='POST'){
 const doc=await customer(req.headers.get('authorization')?.replace(/^Bearer /,''));if(!doc)return fail('Invalid private link.',401);
 const {target,texts}=await req.json();if(!['hi','mr'].includes(target)||!Array.isArray(texts)||!texts.length||texts.length>105||texts.some(s=>typeof s!=='string'||s.length>240))return fail('Invalid translation request.');
 if(!process.env.GOOGLE_TRANSLATE_API_KEY)return fail('Automatic translation is not configured. Enter the Hindi or Marathi spelling manually.',503);
 const now=Date.now(),id=String(doc._id);if(translationAttempts.size>10000)translationAttempts.clear();let entry=translationAttempts.get(id);if(!entry||entry.until<now){entry={until:now+3600000,count:0};translationAttempts.set(id,entry)}if(entry.count>=10)return fail('Translation limit reached. Try again later or enter the text manually.',429);entry.count++;
 const result=await fetch('https://translation.googleapis.com/language/translate/v2?key='+encodeURIComponent(process.env.GOOGLE_TRANSLATE_API_KEY),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({q:texts,source:'en',target,format:'text'}),signal:AbortSignal.timeout(20000)});
 if(!result.ok)return fail('Translation service unavailable. Enter the spelling manually.',502);const data=await result.json();const translations=data.data?.translations?.map(x=>x.translatedText);if(!Array.isArray(translations)||translations.length!==texts.length)return fail('Translation failed.',502);return reply({translations});
 }
 if(path==='customer'){
  const doc=await customer(req.headers.get('authorization')?.replace(/^Bearer /,''));
  if(!doc)return fail('This private link is invalid or has been revoked. Contact SK Digital.',401);
  const type=calendarType(req.nextUrl.searchParams.get('type')),format=formatOf(req.nextUrl.searchParams.get('format'));
  if(!await isVisible(String(doc._id),type,format))return fail('Design not published.',403);
  if(method==='GET')return reply({details:await renderDetails(doc,type),year:year(),canManageLogo:await isAdmin(req)});
  if(!['PUT','DELETE'].includes(method))return fail('Method not allowed.',405);
  let update;
  try{
   if(method==='DELETE')update=calendarCustomerTextUpdate(type,{}, {reset:true});
   else{
    const body=await req.json();
    update=calendarCustomerTextUpdate(type,validated(body));
    if(Object.hasOwn(body,'logoChange')){
     // The private customer link is never proof of administrative access.
     if(!await isAdmin(req))return fail('Only a Calendar administrator can change the logo.',403);
     const key=type==='wall'?'wallDetails':'details';
     if(body.logoChange===null)update.$unset={[key+'.logo']:'',[key+'.logoAssetId']:''};
     else {
      const logo=body.logoChange;
      if(typeof logo!=='string'||logo.length>700000||!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(logo))throw Error('Invalid logo or logo too large.');
      const stored=await storeDetailsLogo(doc,type,{logo});
      update.$set[key+'.logoAssetId']=stored.logoAssetId;
      update.$unset={[key+'.logo']:''};
     }
    }
   }
  }catch(e){return fail(e.message)}
  const saved=await (await centers()).findOneAndUpdate({_id:doc._id,linkVersion:doc.linkVersion||0},update,{returnDocument:'after'});
  if(!saved)return fail('Link revoked.',401);
  return reply({details:await renderDetails(saved,type)});
 }
 if(!path.startsWith('admin/')||!await isAdmin(req))return fail('Administrator sign-in required.',401);
 if(path==='admin/logout'&&method==='POST'){const res=reply({ok:true});res.cookies.set('sk_admin','',{path:'/',maxAge:0,httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production'});return res}
 const c=await centers();
 if(path==='admin/products'&&method==='GET'){const rows=await (await productsCollection()).find({},{projection:{image:0}}).sort({createdAt:1}).limit(100).toArray();return reply({products:rows.map(productView)})}
 if(path==='admin/products'&&method==='POST'){const form=await req.formData();let d;try{d=validateProduct(JSON.parse(form.get('product')))}catch(e){return fail(e.message)}const id=form.get('id'),file=form.get('image');const col=await productsCollection();let imageAssetId;if(file?.size){if(file.size>10*1024*1024)return fail('Image must be under 10 MB.');let image;try{image=await sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:40000000}).rotate().flatten({background:'#fff'}).jpeg({quality:95}).toBuffer()}catch{return fail('Invalid product image.')}imageAssetId=await storeCalendarMedia(await database(),image,'jpg','calendar-products','product')}const update={...d,updatedAt:new Date(),...(imageAssetId?{imageAssetId,hasImage:true}:{})};if(id){if(typeof id!=='string'||!ObjectId.isValid(id))return fail('Invalid product ID.');const r=await col.updateOne({_id:new ObjectId(id)},{$set:update,...(imageAssetId?{$unset:{image:''}}:form.get('removeImage')==='1'?{$unset:{image:'',imageAssetId:'',hasImage:''}}:{})});if(!r.matchedCount)return fail('Product not found.',404)}else{if(await col.countDocuments()>=100)return fail('Maximum 100 additional products.');await col.insertOne({...update,createdAt:new Date()})}return reply({ok:true})}
 if(path==='admin/products'&&method==='DELETE'){const {id}=await req.json();if(typeof id!=='string'||!ObjectId.isValid(id))return fail('Invalid product ID.');await (await productsCollection()).deleteOne({_id:new ObjectId(id)});return reply({ok:true})}
 if(path==='admin/visibility'&&method==='PUT'){
 const body=await req.json();if(!body||typeof body.visible!=='boolean'||!Array.isArray(body.formats)||!body.formats.length||body.formats.some(k=>!formatKeys.includes(k))||!['global','all','selected'].includes(body.scope))return fail('Invalid visibility settings.');
 const keys=[...new Set(body.formats)];const visible=body.visible;
 if(body.scope==='global'){await (await pricesCollection()).updateOne({_id:'formats'},{$set:Object.fromEntries(keys.map(k=>['published.'+k,visible]))},{upsert:true});return reply({ok:true})}
 let filter={};if(body.scope==='selected'){if(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>10000||body.ids.some(id=>typeof id!=='string'||!/^[a-f0-9]{24}$/i.test(id)))return fail('Select valid centres.');filter={_id:{$in:[...new Set(body.ids)].map(id=>new ObjectId(id))}}}
 const result=await c.updateMany(filter,{$set:Object.fromEntries(keys.map(k=>['hiddenFormats.'+k,!visible]))});return reply({ok:true,matched:result.matchedCount,modified:result.modifiedCount});
 }
 if(path==='admin/formats'&&method==='GET'){const scope=req.nextUrl.searchParams.get('scope')||'default';if(!artworkScope(scope))return fail('Invalid centre.');const centre=scope==='default'?null:await c.findOne({_id:new ObjectId(scope)},{projection:{hiddenFormats:1}});return reply({published:await publishedFormats(),hidden:centre?.hiddenFormats||{}})}
 if(path==='admin/formats'&&method==='PUT'){const {type,format,visible,scope='default'}=await req.json();if(!artworkScope(scope)||!['table','wall'].includes(type)||!['3','6'].includes(format)||typeof visible!=='boolean')return fail('Invalid format settings.');if(scope==='default')await (await pricesCollection()).updateOne({_id:'formats'},{$set:{['published.'+designKey(type,format)]:visible}},{upsert:true});else{const r=await c.updateOne({_id:new ObjectId(scope)},{$set:{['hiddenFormats.'+designKey(type,format)]:!visible}});if(!r.matchedCount)return fail('Centre not found.',404)}return reply({ok:true})}
 if(path==='admin/artwork/approve'&&method==='PUT'){const {scope,month,type,format,approved}=await req.json();if(!artworkScope(scope)||!['table','wall'].includes(type)||!['3','6'].includes(format)||typeof approved!=='boolean'||(month!=='*'&&!validSlot(month,format)))return fail('Invalid approval settings.');const filter=month==='*'?{_id:{$regex:'^'+artworkId(scope,'',type,format)}}:{_id:artworkId(scope,month,type,format)};const result=await (await artworkCollection()).updateMany(filter,{$set:{approved,approvedAt:approved?new Date():null}});return reply({updated:result.matchedCount})}
 if(path==='admin/prices'&&method==='GET')return reply({prices:await getPrices()});
 if(path==='admin/prices'&&method==='PUT'){const {prices}=await req.json();if(!Array.isArray(prices)||prices.length>100)return fail('Maximum 100 packages.');const keys=new Set(),ids=new Set();for(const x of prices){if(!x||typeof x.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(x.id)||!['table','wall'].includes(x.type)||!Number.isInteger(x.qty)||x.qty<1||x.qty>100000||!Number.isInteger(x.price)||x.price<1||x.price>10000000||ids.has(x.id)||keys.has(x.type+':'+x.qty))return fail('Use unique quantities and valid positive whole-number prices.');keys.add(x.type+':'+x.qty);ids.add(x.id)}await (await pricesCollection()).replaceOne({_id:'prices'},{_id:'prices',items:prices.map(({id,type,qty,price})=>({id,type,qty,price}))},{upsert:true});return reply({ok:true})}
 if(path==='admin/orders'&&method==='GET'){const orders=await (await database()).collection('calendar_orders').find({},{projection:{details:0}}).sort({createdAt:-1}).limit(500).toArray();return reply({orders})}
 if(path==='admin/centers'&&method==='DELETE'){const {id}=await req.json();if(typeof id!=='string'||!ObjectId.isValid(id))return fail('Invalid centre.');const result=await c.deleteOne({_id:new ObjectId(id)});if(!result.deletedCount)return fail('Centre not found.',404);return reply({ok:true})}
 if(path==='admin/print-data'&&method==='POST'){const {ids,type:requestedType}=await req.json();const type=calendarType(requestedType);if(!Array.isArray(ids)||!ids.length||ids.length>50||ids.some(id=>typeof id!=='string'||!ObjectId.isValid(id)))return fail('Select 1 to 50 centres.');const docs=await c.find({_id:{$in:ids.map(id=>new ObjectId(id))}},{projection:{source:1,details:1,updatedAt:1,wallDetails:1,wallUpdatedAt:1}}).toArray();return reply({year:year(),centers:await Promise.all(ids.map(id=>docs.find(d=>String(d._id)===id)).filter(Boolean).map(async d=>({id:String(d._id),name:d.source.name,details:await renderDetails(d,type),updated:(type==='wall'?d.wallUpdatedAt:d.updatedAt)||null})))})}
 if(path==='admin/artwork'&&method==='GET'){const type=calendarType(req.nextUrl.searchParams.get('type')),format=formatOf(req.nextUrl.searchParams.get('format')),id=req.nextUrl.searchParams.get('scope')||'default',m=req.nextUrl.searchParams.get('month')||'all';if(!artworkScope(id))return fail('Invalid artwork scope.');if(req.nextUrl.searchParams.get('image')==='1'){if(!validSlot(m,format))return fail('Invalid artwork side.');return await artworkFor(id,m,false,type,format,req.nextUrl.searchParams.get('approved')==='1')}const docs=await (await artworkCollection()).find({_id:{$regex:'^'+artworkId(id,'',type,format)}},{projection:{data:0,preview:0}}).toArray();return reply({artwork:docs})}
 if(path==='admin/artwork'&&method==='POST'){const form=await req.formData();const type=calendarType(form.get('type')),format=formatOf(form.get('format')),id=form.get('scope'),m=form.get('month'),mode=form.get('mode'),file=form.get('file');if(!artworkScope(id)||!validSlot(m,format)||!['panel','template','complete'].includes(mode)||format==='3'&&mode!=='complete')return fail('Invalid artwork settings.');if(mode==='complete'&&m==='all')return fail('Complete artwork with printed dates must be assigned to a specific month.');if(id!=='default'&&!await c.findOne({_id:new ObjectId(id)},{projection:{_id:1}}))return fail('Centre not found.',404);if(!file||typeof file.arrayBuffer!=='function'||file.size>10*1024*1024||!file.size)return fail('Choose PNG, JPEG or WebP, up to 10 MB.');const input=Buffer.from(await file.arrayBuffer());let meta,preview,data,mime;try{const image=sharp(input,{limitInputPixels:60000000,failOn:'error'});meta=await image.metadata();if(!['png','jpeg','webp'].includes(meta.format)||!meta.width||!meta.height||meta.pages>1)return fail('Use a single PNG, JPEG or WebP image.');data=meta.orientation&&meta.orientation!==1?await image.rotate().toFormat(meta.format,{quality:100}).toBuffer({resolveWithObject:true}):{data:input,info:{width:meta.width,height:meta.height}};if(data.data.length>12*1024*1024)return fail('Processed artwork is too large.');preview=await sharp(data.data).resize({width:1400,height:1400,fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).jpeg({quality:82}).toBuffer();mime='image/'+meta.format}catch{return fail('Artwork could not be read. Check image format and dimensions.')};const db=await database();const originalAssetId=await storeCalendarMedia(db,data.data,meta.format,id,'original');const previewAssetId=await storeCalendarMedia(db,preview,'jpg',id,'preview');await (await artworkCollection()).replaceOne({_id:artworkId(id,m,type,format)},{_id:artworkId(id,m,type,format),type,format,approved:false,scope:id,month:m,mode,mime,width:data.info.width,height:data.info.height,originalAssetId,previewAssetId,updatedAt:new Date()},{upsert:true});return reply({ok:true,width:data.info.width,height:data.info.height})}
 if(path==='admin/artwork'&&method==='DELETE'){const {scope,month,type:requestedType,format:requestedFormat}=await req.json();const type=calendarType(requestedType),format=formatOf(requestedFormat);if(!artworkScope(scope)||!validSlot(month,format))return fail('Invalid artwork scope.');await (await artworkCollection()).deleteOne({_id:artworkId(scope,month,type,format)});return reply({ok:true})}
 if(path==='admin/centers'&&method==='GET'){const list=await c.find({},{projection:{source:1,linkVersion:1,updatedAt:1,wallUpdatedAt:1,whatsappSentAt:1,hiddenFormats:1}}).sort({'source.name':1}).limit(10000).toArray();return reply({centers:list.map(d=>({id:String(d._id),name:d.source.name,code:d.source.code,phone:d.source.phone,address:d.source.address||'',taluka:d.source.taluka||'',email:d.source.email||'',coordinator:d.source.coordinator||'',area:d.source.area||'',llc:d.source.llc||'',rlc:d.source.rlc||'',alternatePhone:d.source.alternatePhone||'',phoneReview:!!d.source.phoneReview,updated:d.updatedAt||null,wallUpdated:d.wallUpdatedAt||null,hiddenFormats:d.hiddenFormats||{},sent:d.whatsappSentAt||null,url:publicOrigin(req)+'/c/'+linkToken(d)}))})}
 if(path==='admin/centers'&&method==='POST'){const body=await req.json();if(!body||typeof body!=='object'||Array.isArray(body))return fail('Invalid centre details.');const name=clean(body.name,100),number=phone(body.phone),code=clean(body.code,100),address=clean(body.address,180);if(!name||!number)return fail('Enter a centre name and valid mobile number.');const importKey=code?'code:'+code.toLowerCase():'phone:'+number;const extras={taluka:clean(body.taluka,100),email:clean(body.email,150),coordinator:clean(body.coordinator,100),area:clean(body.area,40),llc:clean(body.llc,100),rlc:clean(body.rlc,100)};const doc={importKey,source:{name,phone:number,code,address,...extras},linkVersion:0,createdAt:new Date(),importedAt:new Date()};let result;try{result=await c.insertOne(doc)}catch(e){if(e.code===11000)return fail('A centre with this code or phone already exists. Search the centre list instead.',409);throw e}const url=publicOrigin(req)+'/c/'+linkToken({...doc,_id:result.insertedId});return reply({id:String(result.insertedId),url},201)}
 if(path==='admin/import'&&method==='POST'){const form=await req.formData();const file=form.get('file');if(!file||typeof file.arrayBuffer!=='function'||file.size>5*1024*1024||!(/\.(xlsx|csv)$/i.test(file.name)))return fail('Upload an XLSX or CSV file up to 5 MB.');let sheet;try{sheet=await readImportSheet(Buffer.from(await file.arrayBuffer()),file.name)}catch(e){console.warn('Spreadsheet read failed:',e.name);return fail('Unable to read spreadsheet. Upload a standard XLSX or UTF-8 CSV file.')}if(!sheet||sheet.rowCount>10001)return fail('Use a spreadsheet with up to 10,000 centres.');const cols={};sheet.getRow(1).eachCell((cell,i)=>{const h=header(rowText(cell));for(const [k,a] of Object.entries(aliases))if(a.includes(h))cols[k]=i});if(!cols.name||!cols.phone)return fail('Missing required Centre Name and Phone columns.');let imported=0;const skipped=[],seen=new Set();for(let i=2;i<=sheet.rowCount;i++){const row=sheet.getRow(i);if(!row.hasValues)continue;const get=k=>cols[k]?rowText(row.getCell(cols[k])):'';const name=clean(get('name'),100),number=phone(get('phone')),code=clean(get('code'),100),address=clean(get('address'),180);if(!name||!number){skipped.push('Row '+i+': missing name or valid phone');continue}const importKey=code?'code:'+code.toLowerCase():'phone:'+number;if(seen.has(importKey)){skipped.push('Row '+i+': duplicate centre code or phone');continue}seen.add(importKey);const previous=await c.findOne({importKey},{projection:{source:1,linkVersion:1}});const source={...(previous?.source||{}),name,phone:number,code,address};for(const field of ['taluka','email','coordinator','area','llc','rlc'])if(cols[field])source[field]=clean(get(field),field==='email'?150:100);if(cols.alternatePhone||cols.phoneReview){source.alternatePhone=phone(get('alternatePhone'));source.phoneReview=!!(source.alternatePhone&&source.alternatePhone!==number);if(previous?.source?.phoneReview===false&&previous.source.alternatePhone&&[number,source.alternatePhone].includes(previous.source.phone)&&[number,source.alternatePhone].includes(previous.source.alternatePhone)){source.phone=previous.source.phone;source.alternatePhone=previous.source.alternatePhone;source.phoneReview=false}}if(previous&&previous.source.phone!==source.phone){await c.updateOne({_id:previous._id},{$set:{source,importedAt:new Date()},$inc:{linkVersion:1},$unset:{details:'',updatedAt:'',wallDetails:'',wallUpdatedAt:'',whatsappSentAt:'',whatsappMessageId:''}})}else{await c.updateOne({importKey},{$set:{source,importedAt:new Date()},$setOnInsert:{linkVersion:0,createdAt:new Date()}},{upsert:true})}imported++}return reply({imported,skipped})}
 if(path==='admin/confirm-phone'&&method==='POST'){const {id,number}=await req.json();if(typeof id!=='string'||!ObjectId.isValid(id))return fail('Invalid centre.');const doc=await c.findOne({_id:new ObjectId(id)});if(!doc)return fail('Centre not found.',404);const chosen=phone(number);if(!doc.source.phoneReview||!chosen||![doc.source.phone,doc.source.alternatePhone].includes(chosen))return fail('Select one of the listed numbers.');const other=chosen===doc.source.phone?doc.source.alternatePhone:doc.source.phone;const change=chosen!==doc.source.phone;const update={$set:{'source.phone':chosen,'source.alternatePhone':other,'source.phoneReview':false}};if(change){update.$inc={linkVersion:1};update.$unset={whatsappSentAt:'',whatsappMessageId:''}}await c.updateOne({_id:doc._id,'source.phoneReview':true,'source.phone':doc.source.phone,'source.alternatePhone':doc.source.alternatePhone},update);return reply({ok:true})}
 if(['admin/send','admin/rotate'].includes(path)&&method==='POST'){const {id}=await req.json();if(typeof id!=='string'||!ObjectId.isValid(id))return fail('Invalid centre.');const doc=await c.findOne({_id:new ObjectId(id)});if(!doc)return fail('Centre not found.',404);if(path==='admin/rotate'){await c.updateOne({_id:doc._id},{$inc:{linkVersion:1}});return reply({ok:true})}if(doc.source.phoneReview)return fail('Confirm the correct WhatsApp number before sending.',409);const {WHATSAPP_ACCESS_TOKEN:access,WHATSAPP_PHONE_NUMBER_ID:pid,WHATSAPP_TEMPLATE_NAME:template,WHATSAPP_TEMPLATE_LANGUAGE:lang='en',WHATSAPP_GRAPH_VERSION:version}=process.env;if(!access||!pid||!template||!/^v\d+\.\d+$/.test(version||'')||!/^\d+$/.test(pid))return fail('Configure the WhatsApp Cloud API and approved template first.',503);const response=await fetch('https://graph.facebook.com/'+version+'/'+pid+'/messages',{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:doc.source.phone,type:'template',template:{name:template,language:{code:lang},components:[{type:'body',parameters:[{type:'text',text:doc.source.name}]},{type:'button',sub_type:'url',index:'0',parameters:[{type:'text',text:linkToken(doc)}]}]}}),signal:AbortSignal.timeout(20000)});if(!response.ok)return fail('WhatsApp rejected the request. Check template approval, language, permissions and recipient.',502);const data=await response.json();await c.updateOne({_id:doc._id},{$set:{whatsappSentAt:new Date(),whatsappMessageId:data.messages?.[0]?.id||''}});return reply({ok:true})}
 return fail('Not found.',404);
 }catch(e){console.error('SK Calendar API error',e.name);return fail('Service unavailable. Check configuration or contact the administrator.',503)}}
export const GET=handler;export const POST=handler;export const PUT=handler;export const DELETE=handler;