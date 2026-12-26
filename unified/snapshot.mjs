import 'server-only';
import {MongoClient,ObjectId} from 'mongodb';
import {withSeoSlug} from './sk-product-seo.mjs';
import {defaultPrices} from '../app/(calendar)/lib/orders.mjs';
import {nativeGalleryCards,nativeProductPage,nativeProductSearch,printDesignManifest} from './sk-catalogue-cards.mjs';
// Shared MIS database: SK_COLLECTION_PREFIX=web_ stores website collections as web_<name>.
const skPrefix=()=>{const p=String(process.env.SK_COLLECTION_PREFIX??'').trim();if(p!==''&&p!=='web_')throw new Error('SK_COLLECTION_PREFIX must be empty or web_');return p};
const skName=n=>{const p=skPrefix(),v=String(n);return !p||v.startsWith(p)||v.startsWith('system.')?v:p+v};
const skPrefixed=db=>!skPrefix()?db:new Proxy(db,{get(t,k,r){if(k==='collection')return(n,o)=>t.collection(skName(n),o);if(k==='createCollection')return(n,o)=>t.createCollection(skName(n),o);if(k==='dropDatabase'||k==='dropCollection'||k==='renameCollection')return()=>{throw new Error('Blocked while sharing the MIS database')};const v=Reflect.get(t,k,r);return typeof v==='function'?v.bind(t):v}});
const uri=()=>process.env.SK_SNAPSHOT_URI;
export async function snapshotDb(){
 if(!uri())throw Error('Snapshot connection not configured');
 if(!globalThis.skSnapshotClient)globalThis.skSnapshotClient=new MongoClient(uri(),{serverSelectionTimeoutMS:8000,connectTimeoutMS:8000,maxPoolSize:3}).connect().catch(e=>{delete globalThis.skSnapshotClient;throw e});
 // Shared mode uses the database chosen by configureSharedDatabase (the MIS database).
 const name=skPrefix()?process.env.MONGODB_DB:(process.env.NEXT_PUBLIC_SK_FRESH_START === '1' ? 'sanjusk_fresh' : 'sanjusk');
 if(!name)throw Error('Snapshot database not configured');
 return skPrefixed((await globalThis.skSnapshotClient).db(name));
}
const text=(v,n=100)=>typeof v==='string'?v.slice(0,n):'';
export function cloudImage(value){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='res.cloudinary.com'&&/^\/[\w-]+\/image\/upload\//.test(u.pathname)&&!u.username&&!u.password?u.href:null}catch{return null}}
function publicThemeImage(value) {
 if(/^\/invite-designs\/[a-z0-9-]+\.webp$/.test(value||''))return value;
 const cloud=cloudImage(value);
 if(cloud)return cloud;
 try {
  const url=new URL(value);
  if(url.origin==='https://images.unsplash.com'&&!url.username&&!url.password&&/^\/photo-[a-f0-9-]+$/.test(url.pathname))return url.href;
 } catch {}
 return null;
}
export function mapTheme(x){return {id:String(x._id),name:text(x.name),slug:text(x.slug),category:text(x.eventCategory,60),image:publicThemeImage(x.previewImage),premium:x.isPremium===true}}
export async function publicListing(db, key) {
 if (typeof key !== 'string' || key.length > 150 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(key)) return null;
 const id = /^[a-f0-9]{24}$/i.test(key);
 const doc = await db.collection('listings').findOne(
  {active:{$ne:false},published:{$ne:false},...(id ? {_id:new ObjectId(key)} : {slug:key})},
  {projection:{title:1,slug:1,seoTitle:1,seoDescription:1,description:1,images:1,searchIndexable:1}},
 );
 if (!doc) return null;
 const listing = withSeoSlug(doc);
 return {...listing,image: cloudImage(listing.images?.[0])};
}

export async function publicTheme(db, id) {
 if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) return null;
 const theme = await db.collection('einvite_themes').findOne(
  {_id: new ObjectId(id), isPublished:true, type:'WEBSITE'},
  {projection:{name:1,slug:1,eventCategory:1,previewImage:1,isPremium:1,description:1}},
 );
 return theme ? {
  ...mapTheme(theme),
  slug: typeof theme.slug === 'string' ? theme.slug : '',
  description: text(theme.description,1500),
 } : null;
}
export async function publicCalendars(db) {
 const settings = await db.collection('calendar_settings')
  .find({_id:{$in:['prices','formats']}},{projection:{items:1,published:1}}).toArray();
 const published = settings.find(x=>x._id==='formats')?.published || {};
 const fresh = process.env.NEXT_PUBLIC_SK_FRESH_START === '1';
 const prices = (settings.find(x=>x._id==='prices')?.items ?? defaultPrices)
  .filter(x=>['table','wall'].includes(x.type)&&Number.isInteger(x.qty)&&x.qty>0&&Number.isFinite(x.price)&&x.price>0)
  .map(x=>({type:x.type,qty:x.qty,price:x.price}))
  .sort((a,b)=>a.qty-b.qty);
 // Publish format and pricing metadata independently of private artwork.
 return ['table','wall'].flatMap(type => ['3','6']
  .filter(format => fresh ? published[type+'-'+format] === true : published[type+'-'+format] !== false)
  .map(format => ({ type, format, packages: prices.filter(row => row.type === type) })));

}

function nativeSearch(options) {
 const search=nativeProductSearch(options?.query);
 if(!search)return {};
 return search.id?{_id:new ObjectId(search.id)}:{name:{$regex:search.literal,$options:'i'}};
}

export async function publicThemes(db, options) {
 let cursor = db.collection('einvite_themes').find({isPublished:true,type:'WEBSITE',...nativeSearch(options)},
  {projection:{name:1,slug:1,eventCategory:1,previewImage:1,isPremium:1}})
  .sort({sortOrder:1,_id:1});
 if(options)cursor=cursor.skip(options.offset).limit(options.limit).maxTimeMS(5000);
 const themes=await cursor.toArray();
 return themes.map(mapTheme);
}

async function publicWeddingPdfs(db, options) {
 const themes = await db.collection('einvite_themes').aggregate([
  {$match:{type:'PDF',isPublished:true,...nativeSearch(options)}},
  {$sort:{sortOrder:1,_id:1}},
  {$lookup:{from:'einvite_templates',localField:'_id',foreignField:'themeId',as:'layout',
   pipeline:[{$sort:{createdAt:1}},{$limit:1},{$project:{pages:1}}]}},
  {$match:{'layout.0.pages.0':{$exists:true}}},
  ...(options ? [{$skip:options.offset},{$limit:options.limit}] : []),
  {$project:{name:1,previewImage:1,pageCount:{$size:{$arrayElemAt:['$layout.pages',0]}}}},
 ], options ? {maxTimeMS:5000} : {}).toArray();
 return themes.map(theme => ({ id:String(theme._id), name:text(theme.name), pageCount:theme.pageCount,
  image:publicThemeImage(theme.previewImage) || (/^\/wedding-pdfs\/covers\/(floral|royal)\.svg$/.test(theme.previewImage || '') ? theme.previewImage : null) }));
}

export async function publicCatalogue(db) {
 const [themes, calendars, weddingPdfs] = await Promise.all([publicThemes(db), publicCalendars(db), publicWeddingPdfs(db)]);
 return {themes, calendars, weddingPdfs};
}
export async function publicGallery(db){
 return {version:1,galleryCards:nativeGalleryCards(await publicCatalogue(db))};
}
export async function publicNativeProductPage(db,options){
 const {source,query,offset,limit}=options;
 if(source==='calendar'){
  const needle=query.toLowerCase();
  const calendars=(await publicCalendars(db)).filter(({type,format})=>[
   type+' calendar',type+':'+format,'calendar:'+type+':'+format,format+'-page front & back'
  ].some(value=>value.includes(needle))).slice(offset,offset+limit);
  return nativeProductPage({calendars},options);
 }
 if(source==='wedding-pdf')return nativeProductPage({weddingPdfs:await publicWeddingPdfs(db,options)},options);
 return nativeProductPage({themes:await publicThemes(db,options)},options);
}
// Follow just one published storefront product and its current active pointer.
// The immutable collection is authoritative for dimensions, page count, and version.
export async function publicPrintDesignManifest(db,id){
 if(typeof id!=='string'||!/^[a-f0-9]{24}$/i.test(id))return null;
 const productId=new ObjectId(id);
 const product=await db.collection('listings').findOne({_id:productId,active:{$ne:false},published:{$ne:false}},
  {projection:{slug:1},maxTimeMS:4000});
 if(!product)return null;
 const pointer=await db.collection('print_templates').findOne({_id:productId,'template.enabled':true},
  {projection:{'template.version':1},maxTimeMS:4000});
 const version=pointer?.template?.version;
 if(typeof version!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(version))return null;
 const [revision]=await db.collection('print_template_revisions').aggregate([
  {$match:{_id:String(productId)+':'+version,productId,version,published:true,'template.enabled':true,'template.version':version}},
  {$project:{_id:0,version:1,schemaVersion:1,width:'$template.width',height:'$template.height',
   pageCount:{$cond:[{$isArray:'$template.pages'},{$size:'$template.pages'},0]}}},
 ],{maxTimeMS:4000}).toArray();
 return printDesignManifest({id:String(productId),slug:product.slug,revision});
}
export async function readiness(db){
 const manifest=await db.collection('__sk_migration_manifest').find({_id:{$in:['snapshot:website','snapshot:calendar','snapshot:einvite']}},{projection:{state:1,verifiedAt:1}}).toArray();
 const sources=['website','calendar','einvite'].map(owner=>{const m=manifest.find(x=>x._id==='snapshot:'+owner);return {owner,verified:m?.state==='snapshot_verified',verifiedAt:m?.verifiedAt||null}});
 const [products,centres,themes,orders,artwork]=await Promise.all(['listings','centers','einvite_themes','orders','calendar_artwork'].map(name=>db.collection(name).countDocuments()));
 return {database:db.databaseName,sources,counts:{products,centres,themes,orders,artwork},mode:'snapshot-read-only'};
}
export async function verifyStoreAdmin(token){
 if(typeof token!=='string'||token.length>4096||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return false;
 const origin=['embedded', 'fresh'].includes(process.env.SK_STORE_RUNTIME)
  ? 'http://127.0.0.1:'+process.env.SK_EMBEDDED_PORT+'/_sk-store'
  : 'https://sanju-sk-live.onrender.com';
 try{const r=await fetch(origin+'/api/calendar-auth/issue',{method:'POST',headers:{Authorization:token,'Content-Type':'application/json'},body:'{}',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)return false;const d=await r.json();return typeof d.token==='string'&&Number.isFinite(d.expiresAt)&&d.expiresAt>Date.now()}catch{return false}
}
