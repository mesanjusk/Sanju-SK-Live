import {defaults,paperSizes,planSides,sheetGeometry} from './sheetGeometry.mjs';

const KEY='sk-print-checkpoint:v1';
const TTL_MS=2*60*60*1000;
const HASH=/^[a-f0-9]{64}$/;
const SALT=/^[a-f0-9-]{36}$/;
const counts=['customW','customH','margin','gapX','gapY','rows','cols','copies','markClearance'];

export function printResumeIdentity(order){
 const reference=order?._id,proof=order?.proofRevision,digest=order?.printDesign?.templateSha256;
 const version=order?.printDesign?.template?.version;
 if(order?.printArtworkAllowed!==true||order?.currentProofApproved!==true||order?.approvalSource!=='template'||
   typeof reference!=='string'||!/^[a-f0-9]{24}$/i.test(reference)||
   !Number.isSafeInteger(proof)||proof<1||typeof digest!=='string'||!HASH.test(digest)||
   typeof version!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(version))return null;
 return [reference,proof,digest,version];
}

function normalSettings(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||
   !(raw.paper==='custom'||Object.hasOwn(paperSizes,raw.paper))||
   !['portrait','landscape'].includes(raw.orientation)||
   !['short','long'].includes(raw.flip)||
   ['rotate','crop','duplex'].some(key=>typeof raw[key]!=='boolean'))return null;
 const result={paper:raw.paper,orientation:raw.orientation,flip:raw.duplex?raw.flip:defaults.flip,
   rotate:raw.rotate,crop:raw.crop,duplex:raw.duplex};
 for(const key of counts){
  const value=(raw.paper!=='custom'&&['customW','customH'].includes(key))||(key==='markClearance'&&!raw.crop)
   ?defaults[key]:raw[key];
  if((typeof value!=='number'&&(typeof value!=='string'||!value.trim()))||!Number.isFinite(Number(value)))return null;
  result[key]=Number(value);
 }
 return result;
}

export function sameCheckpointSettings(saved,current){
 return JSON.stringify(saved)===JSON.stringify(normalSettings(current));
}

async function hash(value,cryptoApi){
 const bytes=await cryptoApi.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}

async function describe(order,raw,start,salt,cryptoApi){
 const identity=printResumeIdentity(order),settings=normalSettings(raw);
 if(!identity||!settings||!Number.isSafeInteger(start)||start<0||!SALT.test(salt))return null;
 const t=order.printDesign.template;
 const g=sheetGeometry(t,settings),plan=planSides(t,g,start);
 // Only the digest is persisted. The salt makes unrelated tab checkpoints
 // unlinkable, and none of the artwork or order fields are serialized.
 const fingerprint=await hash(['sk-print-checkpoint:v1',salt,identity,settings,start,plan.end,plan.sheets,
   plan.setsPerBatch,g.w,g.h,g.iw,g.ih],cryptoApi);
 return {settings,start,fingerprint,reference:fingerprint.slice(0,10).toUpperCase()};
}

export async function createPrintCheckpoint(order,settings,start,{cryptoApi=globalThis.crypto,now=Date.now()}={}){
 try{
  const salt=cryptoApi.randomUUID();
  const batch=await describe(order,settings,start,salt,cryptoApi);
  return batch?{salt,savedAt:now,settings:batch.settings,start:batch.start,fingerprint:batch.fingerprint}:null;
 }catch{return null;}
}

export async function resolvePrintCheckpoint(order,record,{cryptoApi=globalThis.crypto,now=Date.now()}={}){
 try{
  if(!record||Object.keys(record).length!==5||!Number.isSafeInteger(record.savedAt)||
    record.savedAt>now||now-record.savedAt>TTL_MS||typeof record.fingerprint!=='string'||!HASH.test(record.fingerprint))return null;
  const batch=await describe(order,record.settings,record.start,record.salt,cryptoApi);
  return batch?.fingerprint===record.fingerprint?batch:null;
 }catch{return null;}
}

// One record per tab. No localStorage fallback, no approval, no artwork,
// no job execution, and the checkpoint expires even if the tab stays open.
export function readPrintCheckpoint(storage){
 try{const raw=(storage??globalThis.sessionStorage).getItem(KEY);return raw&&raw.length<2048?JSON.parse(raw):null;}catch{return null;}
}
export function writePrintCheckpoint(record,storage){
 try{
  const settings=normalSettings(record?.settings);
  if(!settings||!SALT.test(record?.salt)||!HASH.test(record?.fingerprint)||
    !Number.isSafeInteger(record.savedAt)||!Number.isSafeInteger(record.start)||record.start<0)return false;
  const data={salt:record.salt,savedAt:record.savedAt,settings,start:record.start,fingerprint:record.fingerprint};
  (storage??globalThis.sessionStorage).setItem(KEY,JSON.stringify(data));
  return true;
 }catch{return false;}
}
export function forgetPrintCheckpoint(storage){
 try{(storage??globalThis.sessionStorage).removeItem(KEY);}catch{}
}
