import mongoose from 'mongoose';
import {createHash,randomUUID} from 'node:crypto';
import cloudinary from './cloudinary.js';
import {libraryMetadataView} from './assetMetadata.js';

export function assetRecord(upload, {name='',checksum=null,source='catalogue'}={}) {
  if (!upload?.public_id || !upload?.secure_url || !upload?.asset_id || upload.resource_type!=='image' || upload.type!=='upload') throw Error('Invalid public image upload metadata.');
  const url=new URL(upload.secure_url);
  if(url.protocol!=='https:' || url.hostname!=='res.cloudinary.com' || !/^\/[\w-]+\/image\/upload\//.test(url.pathname) || url.username || url.password) throw Error('Invalid Cloudinary delivery URL.');
  // The provider asset ID is stable; version identifies the immutable original.
  const id=createHash('sha256').update(url.pathname.split('/')[1]+':'+upload.asset_id+':'+String(upload.version)).digest('hex');
  return {_id:id,assetUuid:randomUUID(),provider:'cloudinary',providerAssetId:upload.asset_id,publicId:upload.public_id,version:upload.version,originalUrl:url.href,resourceType:'image',visibility:'public',status:'active',name:String(name).slice(0,180),checksum,width:upload.width,height:upload.height,bytes:upload.bytes,format:upload.format,source,createdAt:new Date()};
}
export function assetCollection(){return mongoose.connection.db.collection('assets');}
export async function registerPublicUpload(upload, options){
 const asset=assetRecord(upload,options);
 return persistAsset(asset);
}
async function persistAsset(asset){
 const collection=assetCollection();
 const result=await collection.findOneAndUpdate({_id:asset._id},{$setOnInsert:asset},{upsert:true,returnDocument:'after'});
 return result.value;
}
export async function registeredImageRefs(urls){
 if(!urls?.length)return [];
 const records=await assetCollection().find({originalUrl:{$in:urls},visibility:'public',status:'active'},{projection:{originalUrl:1}}).toArray();
 const byUrl=new Map(records.map(a=>[a.originalUrl,a._id]));
 return urls.map(url=>byUrl.get(url)||null);
}
export async function uploadLibraryImage(buffer,name){
 const checksum=createHash('sha256').update(buffer).digest('hex');
 const existing=await assetCollection().findOne({checksum,visibility:'public',status:'active',resourceType:'image'});
 if(existing)return existing;
 // A deterministic provider key prevents concurrent duplicate uploads. Never overwrite a master.
 const result=await new Promise((resolve,reject)=>{
  const stream=cloudinary.uploader.upload_stream({folder:'sk-media-library',public_id:checksum,overwrite:false,resource_type:'image',allowed_formats:['jpg','jpeg','png','webp']},(error,upload)=>error?reject(error):resolve(upload));
  stream.end(buffer);
 });
 return registerPublicUpload(result,{name,checksum,source:'media-library'});
}
export async function registerPublicVideoUpload(upload,{name='',source='video'}={}){
 if(!upload?.public_id||!upload?.secure_url||!upload?.asset_id||upload.resource_type!=='video'||upload.type!=='upload'||!Number.isSafeInteger(upload.version))throw Error('Invalid video upload metadata.');
 const url=new URL(upload.secure_url);
 if(url.protocol!=='https:'||url.hostname!=='res.cloudinary.com'||!/^\/[\w-]+\/video\/upload\//.test(url.pathname)||url.username||url.password)throw Error('Invalid Cloudinary video URL.');
 const _id=createHash('sha256').update(url.pathname.split('/')[1]+':'+upload.asset_id+':'+String(upload.version)).digest('hex');
 const asset={_id,assetUuid:randomUUID(),provider:'cloudinary',providerAssetId:upload.asset_id,publicId:upload.public_id,version:upload.version,originalUrl:url.href,resourceType:'video',visibility:'public',status:'active',name:String(name).slice(0,180),width:upload.width,height:upload.height,bytes:upload.bytes,format:upload.format,duration:upload.duration,source,createdAt:new Date()};
 return persistAsset(asset);
}
export function publicAssetView(a){return {_id:a._id,assetUuid:a.assetUuid,name:a.name,originalUrl:a.originalUrl,width:a.width,height:a.height,bytes:a.bytes,format:a.format,createdAt:a.createdAt,...libraryMetadataView(a)};}
