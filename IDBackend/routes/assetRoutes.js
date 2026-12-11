import express from 'express';
import multer from 'multer';
import {verifyToken} from '../utils/authMiddleware.js';
import {can} from '../platform/permissions.js';
import {isSupportedImage} from '../utils/imageReplacement.js';
import {assetCollection,uploadLibraryImage,publicAssetView} from '../utils/assetLibrary.js';
import {
 ASSET_LIBRARY_PROJECTION, ASSET_PAGE_SIZE, ASSET_QUERY_TIMEOUT_MS, AssetMetadataError,
 editPublicAssetMetadata, parseAssetLibraryQuery,
} from '../utils/assetMetadata.js';
const router=express.Router();
// media.manage covers admins, accounts with the existing product permission
// (bridged) and designers; see platform/permissions.js.
router.use((req,res,next)=>verifyToken(req,res,()=>{
 if(can(req.user,'media.manage'))return next();
 res.sendStatus(403);
}));
router.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next()});
router.get('/',async(req,res)=>{
 try{
  const {filter,page,skip,limit}=parseAssetLibraryQuery(req.query);
  const rows=await assetCollection().find(filter,{projection:ASSET_LIBRARY_PROJECTION,maxTimeMS:ASSET_QUERY_TIMEOUT_MS})
   .sort({createdAt:-1,_id:1}).skip(skip).limit(limit).toArray();
  res.json({items:rows.slice(0,ASSET_PAGE_SIZE).map(publicAssetView),hasMore:rows.length>ASSET_PAGE_SIZE,page});
 }catch(error){
  if(error instanceof AssetMetadataError)return res.status(400).json({message:error.message});
  res.status(503).json({message:'Media library unavailable.'});
 }
});
router.patch('/:id/metadata',async(req,res)=>{
 if(req.user?.role!=='admin')return res.sendStatus(403);
 try{
  const result=await editPublicAssetMetadata(assetCollection(),req.params.id,req.body);
  if(result.status===409)return res.status(409).json({message:'This item changed. Reload it and try again.'});
  if(result.status===404)return res.status(404).json({message:'Media item not found.'});
  res.json(publicAssetView(result.asset));
 }catch(error){
  if(error instanceof AssetMetadataError)return res.status(400).json({message:error.message});
  res.status(503).json({message:'Media metadata could not be saved.'});
 }
});
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024,files:1,fields:1,parts:2}}).single('image');
router.post('/',(req,res,next)=>upload(req,res,e=>e?res.status(400).json({message:'Choose one image under 10 MB.'}):next()),async(req,res)=>{
 if(!req.file||!isSupportedImage(req.file.buffer))return res.status(400).json({message:'Choose a JPG, PNG or WebP image.'});
 try{res.status(201).json(publicAssetView(await uploadLibraryImage(req.file.buffer,req.file.originalname)))}
 catch{res.status(502).json({message:'Image storage or registration failed. No existing asset was changed.'})}
});
export default router;
