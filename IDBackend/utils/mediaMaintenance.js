import {createHash,randomUUID} from 'node:crypto';
import {isCloudinaryUrl,retainedListingImages} from './resetLegacyMedia.js';
import {stagePrivateCalendarAsset} from './privateCalendarAsset.js';
const hash=b=>createHash('sha256').update(b).digest('hex');
const sample=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2sAAAAASUVORK5CYII=','base64');
export async function probePrivateStorage(cloudinary){
 if(!process.env.CLOUDINARY_CLOUD_NAME||!process.env.CLOUDINARY_API_KEY||!process.env.CLOUDINARY_API_SECRET)throw Error('Cloudinary not configured.');
 const publicId='sk-private-calendar/'+randomUUID();
 let passed=false,removed=false;
 try{
  await stagePrivateCalendarAsset({cloudinary,bytes:sample,format:'png',scope:'synthetic-health-check',role:'original',publicId});passed=true;
 }finally{
  try{const result=await cloudinary.uploader.destroy(publicId,{resource_type:'image',type:'authenticated',invalidate:true});removed=['ok','not found'].includes(result?.result);}catch{}
 }
 return {verified:passed,probeRemoved:removed};
}
const artworkFilter={originalAssetId:{$exists:false},previewAssetId:{$exists:false},approved:{$ne:true},$or:[{data:{$exists:true}},{preview:{$exists:true}}]};
const productFilter={imageAssetId:{$exists:false},image:{$exists:true}};
const logoFilter={$or:[{'details.logo':{$regex:'^data:image/'},'details.logoAssetId':{$exists:false}},{'wallDetails.logo':{$regex:'^data:image/'},'wallDetails.logoAssetId':{$exists:false}}]};
export async function maintenanceCounts(db){
 const count=(name,filter={})=>db.collection(name).countDocuments(filter,{maxTimeMS:15000});
 const [calendarArtwork,approvedArtwork,calendarProducts,centreLogos,publicImages,publicVideos,privateMedia]=await Promise.all([
  count('calendar_artwork',artworkFilter),count('calendar_artwork',{approved:true,$or:[{data:{$exists:true}},{preview:{$exists:true}}]}),count('calendar_products',productFilter),count('centers',logoFilter),count('assets',{visibility:'public',resourceType:'image'}),count('assets',{visibility:'public',resourceType:'video'}),count('assets',{visibility:'private'})
 ]);
 let listings=0,listingReferences=0;
 for await(const row of db.collection('listings').find({images:{$type:'array'}},{projection:{images:1,imageAssetIds:1},batchSize:100,maxTimeMS:15000})){
  const next=retainedListingImages(row);if(next){listings++;listingReferences+=row.images.length-next.images.length}
 }
 return {database:db.databaseName,calendarArtwork,approvedArtwork,calendarProducts,centreLogos,listings,listingReferences,publicImages,publicVideos,privateMedia};
}
// A single bounded batch, with the exact before-image saved transactionally for recovery.
// Only mutable media fields are touched; approved artwork and all order snapshots are excluded.
export async function buildResetBatch(db,BSON,session){
 const rows=[];let size=0;
 async function append(collection,filter,projection,change){
  if(rows.length>=12||size>=20*1024*1024)return;
  for await(const row of db.collection(collection).find(filter,{projection,session,batchSize:1,maxTimeMS:15000}).sort({_id:1})){
   const update=change(row);if(!update)continue;
   const before={...row};delete before._id;
   const weight=BSON.serialize(before).length;
   if(rows.length>=12||size+weight>20*1024*1024)break;
   rows.push({collection,id:row._id,before,update});size+=weight;
  }
 }
 await append('calendar_artwork',artworkFilter,{data:1,preview:1,approved:1,approvedAt:1},()=>({$unset:{data:'',preview:'',approvedAt:''},$set:{approved:false}}));
 await append('calendar_products',productFilter,{image:1,hasImage:1},()=>({$unset:{image:'',hasImage:''}}));
 // Reset only unregistered inline logos, not Cloudinary-backed references.
 await append('centers',logoFilter,{'details.logo':1,'details.logoAssetId':1,'wallDetails.logo':1,'wallDetails.logoAssetId':1},row=>{
  const unset={};for(const key of ['details','wallDetails'])if(!row[key]?.logoAssetId&&typeof row[key]?.logo==='string'&&row[key].logo.startsWith('data:image/'))unset[key+'.logo']='';
  return Object.keys(unset).length?{$unset:unset}:null;
 });
 await append('listings',{images:{$type:'array'}},{images:1,imageAssetIds:1},row=>{const next=retainedListingImages(row);return next?{$set:next}:null});
 const digest=createHash('sha256');for(const row of rows)digest.update(BSON.serialize(row));
 const counts={};for(const row of rows)counts[row.collection]=(counts[row.collection]||0)+1;
 return {rows,summary:{batch:counts,records:rows.length,bytes:size,digest:digest.digest('hex')}};
}
export async function applyResetBatch({db,client,BSON,digest,actor}){
 const backups=db.collection('media_reset_backups');
 await backups.createIndex({expiresAt:1},{expireAfterSeconds:0});
 const session=client.startSession(),runId=randomUUID();
 let result;
 try{
  await session.withTransaction(async()=>{
   const {rows,summary}=await buildResetBatch(db,BSON,session);
   if(summary.digest!==digest)throw Error('STALE_PREVIEW');
   if(!rows.length){result={...summary,cleared:0};return}
   for(const row of rows){
    const at=new Date(),expiresAt=new Date(at.getTime()+7*86400000);
    await backups.insertOne({runId,collection:row.collection,documentId:row.id,before:row.before,actor,createdAt:at,expiresAt},{session});
    const updated=await db.collection(row.collection).updateOne({_id:row.id},{...row.update,$set:{...(row.update.$set||{}),mediaResetAt:at}},{session});
    if(updated.matchedCount!==1)throw Error('RESET_CONFLICT');
   }
   result={...summary,cleared:rows.length,runId,backupDays:7};
  },{readConcern:{level:'snapshot'},writeConcern:{w:'majority'},maxCommitTimeMS:10000});
  return result;
 }finally{await session.endSession()}
}
