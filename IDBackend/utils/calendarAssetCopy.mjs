import {createHash} from 'node:crypto';
import {refuseInSharedMode} from './collectionPrefix.mjs';
const digest=b=>createHash('sha256').update(b).digest('hex');
export function assetBytes(value){if(Buffer.isBuffer(value))return value;if(value?.buffer instanceof Uint8Array)return Buffer.from(value.buffer.subarray(0,value.position??value.buffer.length));throw Error('Invalid artwork bytes')}
export const assetKey=(bytes,kind)=>'sk-unified/calendar/'+kind+'/'+digest(bytes);
export async function verifyAsset(cloud,bytes,kind,fetcher=fetch){
 const publicId=assetKey(bytes,kind);
 const result=await new Promise((resolve,reject)=>{cloud.uploader.upload_stream({public_id:publicId,resource_type:'image',type:'authenticated',overwrite:false,unique_filename:false},(err,r)=>err?reject(err):resolve(r)).end(bytes)});
 const r=result?.format?result:await cloud.api.resource(publicId,{type:'authenticated',resource_type:'image'});
 if(r.type!=='authenticated'||r.public_id!==publicId||!r.format||r.bytes!==bytes.length)throw Error('Cloudinary metadata mismatch');
 const opts={secure:true,resource_type:'image',type:'authenticated',version:r.version,format:r.format};
 const unsigned=cloud.url(publicId,opts),signed=cloud.url(publicId,{...opts,sign_url:true});
 for(const url of [unsigned,signed]){const u=new URL(url);if(u.protocol!=='https:'||u.hostname!=='res.cloudinary.com')throw Error('Unexpected Cloudinary delivery host')}
 const noAuth=await fetcher(unsigned,{redirect:'error',signal:AbortSignal.timeout(20000)});await noAuth.body?.cancel();if(![401,403,404].includes(noAuth.status))throw Error('Unsigned artwork access was not denied');
 const delivered=await fetcher(signed,{redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!delivered.ok||Number(delivered.headers.get('content-length')||0)>12*1024*1024)throw Error('Authenticated artwork download failed');
 const actual=Buffer.from(await delivered.arrayBuffer());if(digest(actual)!==digest(bytes))throw Error('Artwork checksum mismatch');
 return {publicId,format:r.format,version:r.version,bytes:bytes.length,sha256:digest(bytes),type:'authenticated'};
}
export async function copyCalendarAssets(db,cloud,fetcher=fetch){
 if(db.databaseName!=='sanjusk'||cloud.config().cloud_name!=='dmvvfvlrc')throw Error('Unexpected migration destination');
 const manifest=await db.collection('__sk_migration_manifest').findOne({_id:'snapshot:calendar'});if(manifest?.state!=='snapshot_verified')throw Error('Calendar snapshot not verified');
 const refs=db.collection('unified_private_artwork_refs');let count=0,assets=0;
 for await(const row of db.collection('calendar_artwork').find({},{projection:{data:1,preview:1}}).batchSize(1)){
  const original=assetBytes(row.data),preview=assetBytes(row.preview);
  const existing=await refs.findOne({_id:row._id});
  if(existing?.original?.sha256===digest(original)&&existing?.preview?.sha256===digest(preview)){count++;assets+=2;continue;}
  const originalRef=await verifyAsset(cloud,original,'original',fetcher),previewRef=await verifyAsset(cloud,preview,'preview',fetcher);
  await refs.updateOne({_id:row._id},{$set:{original:originalRef,preview:previewRef,verifiedAt:new Date(),source:'calendar-snapshot'}},{upsert:true});
  count++;assets+=2;
 }
 await db.collection('__sk_migration_manifest').updateOne({_id:'cloudinary:calendar'},{$set:{state:'snapshot_verified',records:count,assets,verifiedAt:new Date()}},{upsert:true});
 return {records:count,assets};
}
export async function runCalendarAssetCopy({clientClass,cloud}){
 refuseInSharedMode('Legacy migration copy');
 if(process.env.SK_CLOUDINARY_COPY!=='1')return;
 let client;
 try{if(!process.env.SK_MIGRATION_TARGET_URI)throw Error('Snapshot connection missing');client=new clientClass(process.env.SK_MIGRATION_TARGET_URI,{serverSelectionTimeoutMS:12000,maxPoolSize:2});await client.connect();const result=await copyCalendarAssets(client.db('sanjusk'),cloud);console.log('SK_CLOUDINARY_COMPLETE '+JSON.stringify(result))}
 catch(e){console.error('SK_CLOUDINARY_BLOCKED '+JSON.stringify({name:e.name,code:e.http_code||e.code||null,reason:['Unexpected migration destination','Calendar snapshot not verified','Invalid artwork bytes','Cloudinary metadata mismatch','Unexpected Cloudinary delivery host','Unsigned artwork access was not denied','Authenticated artwork download failed','Artwork checksum mismatch','Snapshot connection missing'].includes(e.message)?e.message:'Cloudinary or database operation failed'}))}
 finally{await client?.close().catch(()=>{})}
}
