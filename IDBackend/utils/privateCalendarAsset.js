import {randomUUID,createHash} from 'node:crypto';
import {sha256} from './mediaMigrationInventory.js';

const MAX=12*1024*1024;
// Storage and verification helper only. The caller must enforce application authorization.
// Never return the signed delivery URL to a browser or persist it in MongoDB.
export async function stagePrivateCalendarAsset({cloudinary,bytes,format,scope,role,fetcher=fetch,publicId:requestedPublicId}){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX||!['png','jpg','jpeg','webp'].includes(format)||!['original','preview'].includes(role)||typeof scope!=='string'||!scope)throw Error('Invalid calendar media.');
 const cloudName=cloudinary.config().cloud_name;
 if(!cloudName)throw Error('Cloudinary not configured.');
 const publicId=requestedPublicId||'sk-private-calendar/'+randomUUID();
 if(!/^sk-private-calendar\/[a-f0-9-]{36}$/.test(publicId))throw Error('Invalid protected asset key.');
 const checksum=sha256(bytes);
 const uploaded=await new Promise((resolve,reject)=>{
   const stream=cloudinary.uploader.upload_stream({public_id:publicId,resource_type:'image',type:'authenticated',overwrite:false,allowed_formats:['png','jpg','jpeg','webp']},(err,value)=>err?reject(err):resolve(value));
   stream.end(bytes);
 });
 if(uploaded?.type!=='authenticated'||uploaded.resource_type!=='image'||!uploaded.asset_id||!Number.isSafeInteger(uploaded.version)||uploaded.public_id!==publicId||!['png','jpg','jpeg','webp'].includes(uploaded.format)||uploaded.bytes!==bytes.length)throw Error('Protected upload verification failed.');
 const signed=cloudinary.utils.private_download_url(publicId,uploaded.format,{resource_type:'image',type:'authenticated',expires_at:Math.floor(Date.now()/1000)+120,attachment:false});
 const u=new URL(signed);
 if(u.protocol!=='https:'||u.hostname!=='api.cloudinary.com'||!u.pathname.startsWith('/v1_1/'+cloudName+'/image/download')||u.username||u.password)throw Error('Invalid signed download endpoint.');
 const response=await fetcher(signed,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});
 if(!response.ok||!response.body)throw Error('Protected download failed.');
 let length=0;const chunks=[];
 for await(const chunk of response.body){length+=chunk.length;if(length>MAX||length>bytes.length)throw Error('Downloaded media size mismatch.');chunks.push(Buffer.from(chunk));}
 if(length!==bytes.length||sha256(Buffer.concat(chunks))!==checksum)throw Error('Downloaded media checksum mismatch.');
 const id=createHash('sha256').update(cloudName+':'+uploaded.asset_id+':'+String(uploaded.version)).digest('hex');
 return {_id:id,provider:'cloudinary',providerAssetId:uploaded.asset_id,publicId,version:uploaded.version,resourceType:'image',deliveryType:'authenticated',visibility:'private',status:'staged',source:'calendar-artwork',scope,role,checksum,bytes:length,width:uploaded.width,height:uploaded.height,format:uploaded.format,createdAt:new Date()};
}
