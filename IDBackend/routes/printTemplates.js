import express from 'express';
import mongoose from 'mongoose';
import Listing from '../models/Listing.js';
import {verifyToken} from '../utils/authMiddleware.js';
import {assetCollection} from '../utils/assetLibrary.js';
import {normalizeTemplate} from '../utils/printTemplate.js';
const router=express.Router();
const templates=()=>mongoose.connection.db.collection('print_templates');
function staff(req,res,next){verifyToken(req,res,()=>{if(req.user?.role==='admin'||req.user?.permissions?.canManageProducts===true)return next();res.sendStatus(403)})}
router.get('/admin/:id',staff,async(req,res)=>{try{if(!mongoose.isValidObjectId(req.params.id))return res.sendStatus(400);res.set('Cache-Control','no-store');const id=new mongoose.Types.ObjectId(req.params.id);const doc=await templates().findOne({_id:id});return res.json({template:doc?.template||null})}catch{return res.sendStatus(503)}});
router.put('/admin/:id',staff,async(req,res)=>{try{if(!mongoose.isValidObjectId(req.params.id))return res.sendStatus(400);const product=await Listing.findById(req.params.id).select('images').lean();if(!product)return res.sendStatus(404);
 let template;try{const urls=Array.isArray(req.body?.pages)?req.body.pages.slice(0,12).map(p=>p?.background).filter(v=>typeof v==='string'):[];const shared=await assetCollection().find({originalUrl:{$in:urls},visibility:'public',status:'active'},{projection:{originalUrl:1}}).toArray();template=normalizeTemplate(req.body,[...(product.images||[]),...shared.map(a=>a.originalUrl)])}catch(e){return res.status(422).json({message:e.message})}
 await templates().updateOne({_id:product._id},{$set:{template,updatedAt:new Date()}},{upsert:true});
 return res.json({template});
}catch{return res.status(503).json({message:'Could not save template.'})}});
router.get('/:id',async(req,res)=>{try{if(!mongoose.isValidObjectId(req.params.id))return res.sendStatus(400);const product=await Listing.findOne({_id:req.params.id,active:{$ne:false},published:{$ne:false}}).select('_id').lean();if(!product)return res.sendStatus(404);
 const doc=await templates().findOne({_id:product._id});res.set('Cache-Control','no-store');return res.json({template:doc?.template?.enabled?doc.template:null});
}catch{return res.sendStatus(503)}});
export default router;
