import 'server-only';
import {MongoClient,ObjectId} from 'mongodb';
const uri=()=>process.env.SK_SNAPSHOT_URI;
export async function snapshotDb(){
 if(!uri())throw Error('Snapshot connection not configured');
 if(!globalThis.skSnapshotClient)globalThis.skSnapshotClient=new MongoClient(uri(),{serverSelectionTimeoutMS:8000,connectTimeoutMS:8000,maxPoolSize:3}).connect().catch(e=>{delete globalThis.skSnapshotClient;throw e});
 return (await globalThis.skSnapshotClient).db('sanjusk');
}
const text=(v,n=100)=>typeof v==='string'?v.slice(0,n):'';
export function cloudImage(value){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='res.cloudinary.com'&&/^\/[\w-]+\/image\/upload\//.test(u.pathname)&&!u.username&&!u.password?u.href:null}catch{return null}}
export function mapTheme(x){return {id:String(x._id),name:text(x.name),slug:text(x.slug),category:text(x.eventCategory,60),image:cloudImage(x.previewImage),premium:x.isPremium===true}}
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
export async function publicCatalogue(db){
 const [themes,settings]=await Promise.all([
 db.collection('einvite_themes').find({isPublished:true,type:'WEBSITE'},{projection:{name:1,slug:1,eventCategory:1,previewImage:1,isPremium:1}}).sort({sortOrder:1,_id:1}).toArray(),
 db.collection('calendar_settings').find({_id:{$in:['prices','formats']}},{projection:{items:1,published:1}}).toArray()
 ]);
 const published=settings.find(x=>x._id==='formats')?.published||{};
 const prices=(settings.find(x=>x._id==='prices')?.items||[]).filter(x=>['table','wall'].includes(x.type)&&Number.isInteger(x.qty)&&x.qty>0&&Number.isFinite(x.price)&&x.price>0).map(x=>({type:x.type,qty:x.qty,price:x.price})).sort((a,b)=>a.qty-b.qty);
 const calendars=['table','wall'].flatMap(type=>['3','6'].filter(f=>published[type+'-'+f]!==false).map(format=>({type,format,packages:prices.filter(x=>x.type===type)})));
 return {themes:themes.map(mapTheme),calendars};
}
export async function readiness(db){
 const manifest=await db.collection('__sk_migration_manifest').find({_id:{$in:['snapshot:website','snapshot:calendar','snapshot:einvite']}},{projection:{state:1,verifiedAt:1}}).toArray();
 const sources=['website','calendar','einvite'].map(owner=>{const m=manifest.find(x=>x._id==='snapshot:'+owner);return {owner,verified:m?.state==='snapshot_verified',verifiedAt:m?.verifiedAt||null}});
 const [products,centres,themes,orders,artwork]=await Promise.all(['listings','centers','einvite_themes','orders','calendar_artwork'].map(name=>db.collection(name).countDocuments()));
 return {database:db.databaseName,sources,counts:{products,centres,themes,orders,artwork},mode:'snapshot-read-only'};
}
export async function verifyStoreAdmin(token){
 if(typeof token!=='string'||token.length>4096||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return false;
 const origin=process.env.SK_STORE_RUNTIME==='embedded'
  ? 'http://127.0.0.1:'+process.env.SK_EMBEDDED_PORT+'/_sk-store'
  : 'https://sanju-sk-live.onrender.com';
 try{const r=await fetch(origin+'/api/calendar-auth/issue',{method:'POST',headers:{Authorization:token,'Content-Type':'application/json'},body:'{}',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)return false;const d=await r.json();return typeof d.token==='string'&&Number.isFinite(d.expiresAt)&&d.expiresAt>Date.now()}catch{return false}
}
