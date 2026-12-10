import {v2 as cloudinary} from 'cloudinary';
import {createHash,randomUUID} from 'node:crypto';
const MAX=12*1024*1024;
const hash=b=>createHash('sha256').update(b).digest('hex');
const validRoles=['original','preview','product','logo-table','logo-wall'];
export function legacyBytes(value){
 if(Buffer.isBuffer(value))return value;
 if(value?._bsontype==='Binary'&&typeof value.value==='function')return Buffer.from(value.value());
 if(value instanceof Uint8Array)return Buffer.from(value);
 return null;
}
function configured(client){
 const {CLOUDINARY_CLOUD_NAME:cloud_name,CLOUDINARY_API_KEY:api_key,CLOUDINARY_API_SECRET:api_secret}=process.env;
 if(!cloud_name||!api_key||!api_secret||!/^[-\w]+$/.test(cloud_name))throw Error('Calendar Cloudinary storage not configured');
 client.config({cloud_name,api_key,api_secret,secure:true});
 return cloud_name;
}
export async function readProtected(record,client=cloudinary,fetcher=fetch){
 const cloudName=configured(client);
 if(!record||record.provider!=='cloudinary'||record.visibility!=='private'||record.deliveryType!=='authenticated'||record.resourceType!=='image'||record.cloudName!==cloudName||!/^sk-private-calendar\/[a-f0-9-]{36}$/.test(record.publicId)||!['png','jpg','jpeg','webp'].includes(record.format)||!Number.isInteger(record.bytes)||record.bytes<1||record.bytes>MAX||!/^[a-f0-9]{64}$/.test(record.checksum))throw Error('Invalid calendar asset');
 const signed=client.utils.private_download_url(record.publicId,record.format,{resource_type:'image',type:'authenticated',expires_at:Math.floor(Date.now()/1000)+120,attachment:false});
 const u=new URL(signed);
 if(u.protocol!=='https:'||u.hostname!=='api.cloudinary.com'||u.pathname!=='/v1_1/'+cloudName+'/image/download'||u.username||u.password)throw Error('Invalid protected download');
 const response=await fetcher(signed,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});
 if(!response.ok||!response.body)throw Error('Protected calendar media unavailable');
 const chunks=[];let length=0;
 for await(const chunk of response.body){length+=chunk.length;if(length>record.bytes)throw Error('Calendar media length mismatch');chunks.push(Buffer.from(chunk));}
 const bytes=Buffer.concat(chunks);
 if(length!==record.bytes||hash(bytes)!==record.checksum)throw Error('Calendar media checksum mismatch');
 return bytes;
}
export async function storeCalendarMedia(db,bytes,format,scope,role,{client=cloudinary,fetcher=fetch}={}){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX||!['png','jpg','jpeg','webp'].includes(format)||typeof scope!=='string'||!scope||!validRoles.includes(role))throw Error('Invalid calendar media');
 const cloudName=configured(client),publicId='sk-private-calendar/'+randomUUID();
 const upload=await new Promise((resolve,reject)=>{
  const stream=client.uploader.upload_stream({public_id:publicId,resource_type:'image',type:'authenticated',overwrite:false,allowed_formats:['png','jpg','jpeg','webp']},(error,result)=>error?reject(error):resolve(result));stream.end(bytes);
 });
 if(upload?.type!=='authenticated'||upload.resource_type!=='image'||upload.public_id!==publicId||!upload.asset_id||!Number.isInteger(upload.version)||upload.bytes!==bytes.length||!['png','jpg','jpeg','webp'].includes(upload.format))throw Error('Private Cloudinary upload verification failed');
 const _id=hash(cloudName+':'+upload.asset_id+':'+String(upload.version));
 const record={_id,assetUuid:randomUUID(),provider:'cloudinary',cloudName,providerAssetId:upload.asset_id,publicId,version:upload.version,resourceType:'image',deliveryType:'authenticated',visibility:'private',status:'active',source:'calendar',scope,role,checksum:hash(bytes),bytes:bytes.length,width:upload.width,height:upload.height,format:upload.format,createdAt:new Date()};
 await readProtected(record,client,fetcher);
 await db.collection('assets').updateOne({_id},{$setOnInsert:record},{upsert:true});
 return _id;
}
export async function loadCalendarMedia(db,id,scope,role,opts={}){
 if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)||!validRoles.includes(role))throw Error('Invalid media reference');
 const asset=await db.collection('assets').findOne({_id:id,scope,role,visibility:'private',status:'active',source:'calendar'});
 if(!asset)throw Error('Calendar media not found');
 return readProtected(asset,opts.client||cloudinary,opts.fetcher||fetch);
}
