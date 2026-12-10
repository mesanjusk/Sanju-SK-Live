import express from 'express';
import mongoose from 'mongoose';
import Listing from '../models/Listing.js';
import {verifyToken} from '../utils/authMiddleware.js';
import {assetCollection} from '../utils/assetLibrary.js';
import {normalizeTemplate} from '../utils/printTemplate.js';
import {getPrintRevision,isDesignUuid,isTemplateVersion,LEGACY_REVISION_MESSAGE,listPrintRevisions,PrintRevisionConflict,PrintRevisionPreconditionRequired,publishedPrintTemplate,savePrintRevision,StalePrintTemplate} from '../utils/printTemplateRevisions.js';

const router=express.Router();
const templates=()=>mongoose.connection.db.collection('print_templates');
const revisions=()=>mongoose.connection.db.collection('print_template_revisions');
function staff(req,res,next){verifyToken(req,res,()=>{if(req.user?.role==='admin'||req.user?.permissions?.canManageProducts===true)return next();res.sendStatus(403)})}
const productId=value=>/^[0-9a-f]{24}$/i.test(value)?new mongoose.Types.ObjectId(value):null;

router.get('/admin/:id/revisions',staff,async(req,res)=>{
 const id=productId(req.params.id),after=req.query.after;
 if(!id||(after!==undefined&&!isTemplateVersion(after)))return res.sendStatus(400);
 try{
  res.set('Cache-Control','private, no-store');
  return res.json(await listPrintRevisions({revisions:revisions(),productId:id,after}));
 }catch{return res.sendStatus(503)}
});
router.get('/admin/:id/revisions/:version',staff,async(req,res)=>{
 const id=productId(req.params.id),version=req.params.version;
 if(!id||!isTemplateVersion(version))return res.sendStatus(400);
 try{
  res.set('Cache-Control','private, no-store');
  const revision=await getPrintRevision({revisions:revisions(),productId:id,version});
  return revision?res.json({revision}):res.sendStatus(404);
 }catch{return res.sendStatus(503)}
});
router.get('/admin/:id',staff,async(req,res)=>{try{const id=productId(req.params.id);if(!id)return res.sendStatus(400);res.set('Cache-Control','no-store');const doc=await templates().findOne({_id:id});const saved=doc?.template??null;const editBlocked=saved!==null&&!isTemplateVersion(saved.version)?LEGACY_REVISION_MESSAGE:null;return res.json({template:saved,editBlocked,designUuid:isDesignUuid(doc?.designUuid)?doc.designUuid:null})}catch{return res.sendStatus(503)}});
router.put('/admin/:id',staff,async(req,res)=>{try{
 const id=productId(req.params.id);if(!id)return res.sendStatus(400);
 res.set('Cache-Control','private, no-store');
 const product=await Listing.findById(id).select('images productUuid').lean();if(!product)return res.sendStatus(404);
 const expectedVersion=req.body?.version;
 if(expectedVersion===undefined)return res.status(428).json({message:'Reload the template editor before saving. An expected version is required.'});
 if(expectedVersion!==null&&!isTemplateVersion(expectedVersion))return res.status(422).json({message:'Invalid expected template version.'});
 let template;try{const urls=Array.isArray(req.body?.pages)?req.body.pages.slice(0,12).map(p=>p?.background).filter(v=>typeof v==='string'):[];const shared=await assetCollection().find({originalUrl:{$in:urls},visibility:'public',status:'active'},{projection:{originalUrl:1}}).toArray();template=normalizeTemplate(req.body,[...(product.images||[]),...shared.map(a=>a.originalUrl)])}catch(e){return res.status(422).json({message:e.message})}
 const identities=await savePrintRevision({
  templates:templates(),revisions:revisions(),client:mongoose.connection.getClient(),productId:product._id,productUuid:product.productUuid,
  next:template,expectedVersion,actorId:String(req.user.id),
 });
 return res.json({template,...identities});
}catch(e){
 if(e instanceof PrintRevisionPreconditionRequired)return res.status(428).json({message:e.message});
 if(e instanceof StalePrintTemplate||e instanceof PrintRevisionConflict)return res.status(409).json({message:e.message});
 return res.status(503).json({message:'Could not save template.'});
}});
router.get('/:id',async(req,res)=>{try{if(!mongoose.isValidObjectId(req.params.id))return res.sendStatus(400);const product=await Listing.findOne({_id:req.params.id,active:{$ne:false},published:{$ne:false}}).select('_id').lean();if(!product)return res.sendStatus(404);
 const doc=await templates().findOne({_id:product._id},{projection:{_id:0,template:1}});res.set('Cache-Control','no-store');return res.json({template:publishedPrintTemplate(doc)});
}catch{return res.sendStatus(503)}});
export default router;
