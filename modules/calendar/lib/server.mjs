import {MongoClient,ObjectId} from 'mongodb';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {verifyCalendarSession} from './shared-admin.mjs';
const secret=()=>{const s=process.env.APP_SECRET;if(!s||s.length<32)throw new Error('Configure APP_SECRET (32+ characters)');return s};
export const sign=(value)=>createHmac('sha256',secret()).update(value).digest('base64url');
export function equal(a,b){const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&timingSafeEqual(x,y)}
// Shared MIS database: SK_COLLECTION_PREFIX=web_ stores website collections as web_<name>.
const skPrefix=()=>{const p=String(process.env.SK_COLLECTION_PREFIX??'').trim();if(p!==''&&p!=='web_')throw new Error('SK_COLLECTION_PREFIX must be empty or web_');return p};
const skName=n=>{const p=skPrefix(),v=String(n);return !p||v.startsWith(p)||v.startsWith('system.')?v:p+v};
const skPrefixed=db=>!skPrefix()?db:new Proxy(db,{get(t,k,r){if(k==='collection')return(n,o)=>t.collection(skName(n),o);if(k==='createCollection')return(n,o)=>t.createCollection(skName(n),o);if(k==='dropDatabase'||k==='dropCollection'||k==='renameCollection')return()=>{throw new Error('Blocked while sharing the MIS database')};const v=Reflect.get(t,k,r);return typeof v==='function'?v.bind(t):v}});
export async function database(){if(!process.env.MONGODB_URI)throw new Error('Configure MONGODB_URI');if(!globalThis.skMongo)globalThis.skMongo=new MongoClient(process.env.MONGODB_URI).connect().catch(e=>{delete globalThis.skMongo;throw e});return skPrefixed((await globalThis.skMongo).db(process.env.MONGODB_DB||'sk_calendar'))}
export async function centers(){
 const collection=(await database()).collection('centers');
 if(['embedded','fresh'].includes(process.env.SK_STORE_RUNTIME))return collection;
 if(!globalThis.skIndex)globalThis.skIndex=collection.createIndex({importKey:1},{unique:true}).catch(e=>{delete globalThis.skIndex;throw e});
 await globalThis.skIndex;
 return collection;
}
export function linkToken(doc){const payload=String(doc._id)+'.'+(doc.linkVersion||0);return payload+'.'+sign('customer:'+payload)}
export async function customer(token){const [id,ver,sig,...rest]=String(token||'').split('.');if(rest.length||!ObjectId.isValid(id||'')||!/^\d+$/.test(ver||'')||!equal(sig,sign('customer:'+id+'.'+ver)))return null;const doc=await (await centers()).findOne({_id:new ObjectId(id)});return doc&&(doc.linkVersion||0)===Number(ver)?doc:null}
export function adminCookie(){const exp=Date.now()+8*60*60*1000;return exp+'.'+sign('admin:'+exp)}
export async function isAdmin(req){const token=req.cookies.get('sk_admin')?.value||'';if(token.split('.').length===3)return Boolean(await verifyCalendarSession(token));if(process.env.CALENDAR_LEGACY_ADMIN_LOGIN!=='true')return false;const [exp,sig]=token.split('.');return /^\d+$/.test(exp||'')&&Number(exp)>Date.now()&&equal(sig,sign('admin:'+exp))}
export function publicOrigin(req){return (process.env.PUBLIC_ORIGIN||process.env.RENDER_EXTERNAL_URL||new URL(req.url).origin).replace(/\/$/,'')}
export const year=()=>{const y=Number(process.env.CALENDAR_YEAR||2027);return Number.isInteger(y)&&y>=2000&&y<=2100?y:2027};