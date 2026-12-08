import express from 'express';
import multer from 'multer';
import {verifyToken} from '../utils/authMiddleware.js';
import {isSupportedImage} from '../utils/imageReplacement.js';
import {assetCollection,uploadLibraryImage,publicAssetView} from '../utils/assetLibrary.js';
const router=express.Router();
router.use((req,res,next)=>verifyToken(req,res,()=>{
 if(req.user?.role==='admin'||req.user?.permissions?.canManageProducts===true)return next();
 res.sendStatus(403);
}));
router.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next()});
router.get('/',async(req,res)=>{
 try{
  const page=Math.min(10000,Math.max(1,parseInt(req.query.page,10)||1));
  const q=String(req.query.q||'').trim().slice(0,80);
  const filter={visibility:'public',status:'active',resourceType:'image',...(q?{name:{$regex:q.replace(/[.*+?^$\{\}()|[\]\\]/g,'\\$&'),$options:'i'}}:{})};
  const rows=await assetCollection().find(filter).sort({createdAt:-1,_id:1}).skip((page-1)*40).limit(41).toArray();
  res.json({items:rows.slice(0,40).map(publicAssetView),hasMore:rows.length>40,page});
 }catch{res.status(503).json({message:'Media library unavailable.'})}
});
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024,files:1,fields:0,parts:1}}).single('image');
router.post('/',(req,res,next)=>upload(req,res,e=>e?res.status(400).json({message:'Choose one image under 10 MB.'}):next()),async(req,res)=>{
 if(!req.file||!isSupportedImage(req.file.buffer))return res.status(400).json({message:'Choose a JPG, PNG or WebP image.'});
 try{res.status(201).json(publicAssetView(await uploadLibraryImage(req.file.buffer,req.file.originalname)))}
 catch{res.status(502).json({message:'Image storage or registration failed. No existing asset was changed.'})}
});
export default router;
