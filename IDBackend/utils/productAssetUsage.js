import {planImageReplacement} from './imageReplacement.js';

const assetIdPattern=/^[a-f0-9]{64}$/;
const unavailable=()=>Object.assign(Error('Choose a valid public library image.'),{status:400});
function isPublicOriginal(asset,id,cloudName){
 if(!asset||asset._id!==id||asset.provider!=='cloudinary'||asset.visibility!=='public'||
  asset.status!=='active'||asset.resourceType!=='image'||!/^[a-z\d_-]+$/.test(cloudName||''))return false;
 try{
  const url=new URL(asset.originalUrl);
  const prefix='/'+cloudName+'/image/upload/';
  return url.origin==='https://res.cloudinary.com'&&!url.username&&!url.password&&!url.search&&!url.hash&&
    url.pathname.startsWith(prefix)&&url.pathname.length>prefix.length;
 }catch{return false;}
}

// Only the selected slot becomes a new usage. Keep the original links of
// surviving slots (including null for legacy URLs) instead of reassigning IDs
// based on URL alone; a URL may have more than one registry row.
export async function planProductLibraryAttachment({current,expected,mode,slot,assetId,fileCount,assets,cloudName}){
 if(typeof assetId!=='string'||!assetIdPattern.test(assetId)||fileCount!==0)throw unavailable();
 const existing=current.images||[];
 if(mode==='slot'&&!/^[0-3]$/.test(String(slot??'')))throw Object.assign(Error('Choose a valid image to replace.'),{status:400});
 // Reuse the upload handler's validation and stale-image check before looking up an asset.
 let plan;
 try{plan=planImageReplacement({current:existing,expected,mode:mode==='append'?'all':mode,slot:Number(slot),count:1});}
 catch(error){error.status??=400;throw error;}
 if(mode==='append'&&existing.length>=4)throw Object.assign(Error('Choose a slot to replace. Products can have four images.'),{status:400});
 const asset=await assets.findOne({_id:assetId,provider:'cloudinary',visibility:'public',status:'active',resourceType:'image'},
  {projection:{_id:1,provider:1,visibility:1,status:1,resourceType:1,originalUrl:1},maxTimeMS:3000});
 if(!isPublicOriginal(asset,assetId,cloudName))throw unavailable();
 const prior=Array.isArray(current.imageAssetIds)?current.imageAssetIds:[];
 const refs=existing.map((_,i)=>typeof prior[i]==='string'&&assetIdPattern.test(prior[i])?prior[i]:null);
 const images=mode==='append'?[...existing,asset.originalUrl]:plan([asset.originalUrl]);
 const imageAssetIds=mode==='append'?[...refs,assetId]:mode==='all'?[assetId]:refs.map((ref,i)=>i===Number(slot)?assetId:ref);
 return {images,imageAssetIds};
}

export function listingImageCompareAndSet(current){
 const fieldMatch=(key,value)=>Array.isArray(value)?{[key]:value}:
  {$or:[{[key]:{$exists:false}},{[key]:null},{[key]:[]}]};
 return {_id:current._id,$and:[fieldMatch('images',current.images),fieldMatch('imageAssetIds',current.imageAssetIds)]};
}
