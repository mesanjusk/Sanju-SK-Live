// Scope-limited cleanup; never drops records or Cloudinary objects.
export function isCloudinaryUrl(value){
 if(typeof value!=='string')return false;
 try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='res.cloudinary.com'&&!u.username&&!u.password&&/^\/[\w-]+\/(image|video|raw)\/(upload|private|authenticated)\//.test(u.pathname)}catch{return false}
}
export function retainedListingImages(row){
 if(!Array.isArray(row.images))return null;
 const indexes=row.images.map((url,i)=>isCloudinaryUrl(url)?i:-1).filter(i=>i>=0);
 if(indexes.length===row.images.length)return null;
 return {images:indexes.map(i=>row.images[i]),imageAssetIds:indexes.map(i=>row.imageAssetIds?.[i]||null)};
}
export async function resetLegacyMedia(db,{apply=false}={}){
 const report={mode:apply?'apply':'preview',calendarArtwork:0,calendarProducts:0,listingMedia:0,listingReferencesRemoved:0};
 const artwork=db.collection('calendar_artwork'),products=db.collection('calendar_products');
 // Only unregistered artwork with binary data; mixed/reference-backed rows require review.
 const a={originalAssetId:{$exists:false},previewAssetId:{$exists:false},$or:[{data:{$exists:true}},{preview:{$exists:true}}]};
 const p={imageAssetId:{$exists:false},image:{$exists:true}};
 report.calendarArtwork=await artwork.countDocuments(a);
 report.calendarProducts=await products.countDocuments(p);
 if(apply){
  report.calendarArtworkCleared=(await artwork.updateMany(a,{$unset:{data:'',preview:'',approvedAt:''},$set:{approved:false,mediaResetAt:new Date()}})).modifiedCount;
  report.calendarProductsCleared=(await products.updateMany(p,{$unset:{image:'',hasImage:''},$set:{mediaResetAt:new Date()}})).modifiedCount;
 }
 const listings=db.collection('listings');
 for await(const row of listings.find({images:{$type:'array'}},{projection:{images:1,imageAssetIds:1},batchSize:100})){
  const next=retainedListingImages(row);if(!next)continue;
  report.listingMedia++;report.listingReferencesRemoved+=row.images.length-next.images.length;
  if(apply){
   const match={_id:row._id,images:row.images,...(row.imageAssetIds===undefined?{imageAssetIds:{$exists:false}}:{imageAssetIds:row.imageAssetIds})};
   const result=await listings.updateOne(match,{$set:{...next,mediaResetAt:new Date()}});
   report.listingsCleared=(report.listingsCleared||0)+result.modifiedCount;
   report.concurrentChanges=(report.concurrentChanges||0)+(result.matchedCount?0:1);
  }
 }
 return report;
}
