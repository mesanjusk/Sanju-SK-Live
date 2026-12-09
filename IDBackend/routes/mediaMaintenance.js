import express from 'express';
import mongoose from 'mongoose';
import {verifyToken} from '../utils/authMiddleware.js';
import Users from '../models/User.js';
import {createDependencyInventoryHandler,findActiveInventoryAdmin} from '../utils/mediaMaintenanceDependencies.js';
import {createProductUuidReadinessHandler} from '../utils/productUuidReadiness.js';
import cloudinary from '../utils/cloudinary.js';
import {maintenanceCounts,buildResetBatch,applyResetBatch,probePrivateStorage} from '../utils/mediaMaintenance.js';
const router=express.Router();
router.use(verifyToken,(req,res,next)=>{res.set('Cache-Control','private, no-store');if(req.user?.role!=='admin')return res.sendStatus(403);next()});
const lookupActiveAdmin=(id,db)=>findActiveInventoryAdmin(db.collection(Users.collection.collectionName),new mongoose.Types.ObjectId(id));
router.get('/product-uuid-readiness',createProductUuidReadinessHandler({
 connection:mongoose.connection,
 lookupAdmin:lookupActiveAdmin,
 runtime:()=>({mode:process.env.SK_STORE_RUNTIME,database:process.env.MONGODB_DB}),
}));
router.get('/dependencies',createDependencyInventoryHandler({
 connection:mongoose.connection,
 lookupAdmin:lookupActiveAdmin,
 expectedDatabase:()=>process.env.MONGODB_DB,
 cloudName:()=>process.env.CLOUDINARY_CLOUD_NAME,
}));
const probes=new Map();
let busy=false;
function db(){const database=mongoose.connection.db;if(!database||!['sanjusk','sanjusk_fresh'].includes(database.databaseName))throw Error('Unexpected database');return database}
router.get('/preview',async(req,res)=>{
 try{const database=db(),counts=await maintenanceCounts(database),{summary}=await buildResetBatch(database,mongoose.mongo.BSON);res.json({counts,summary,probeVerifiedUntil:probes.get(String(req.user.id))||0});}
 catch{return res.status(503).json({message:'Media inventory unavailable.'})}
});
router.post('/probe',async(req,res)=>{
 if(busy)return res.status(409).json({message:'Another media maintenance action is running.'});
 busy=true;
 try{const result=await probePrivateStorage(cloudinary);if(!result.verified||!result.probeRemoved)throw Error('Probe cleanup incomplete');const expiresAt=Date.now()+15*60*1000;probes.set(String(req.user.id),expiresAt);res.json({...result,expiresAt});}
 catch{probes.delete(String(req.user.id));res.status(502).json({message:'Protected Cloudinary upload/download verification failed. No existing media was changed.'})}
 finally{busy=false}
});
router.post('/reset',async(req,res)=>{
 if(busy)return res.status(409).json({message:'Another media maintenance action is running.'});
 if(req.body?.confirmation!=='RESET REPLACEABLE MEDIA'||!/^[a-f0-9]{64}$/.test(req.body?.digest||''))return res.status(400).json({message:'Review the batch and enter the exact confirmation.'});
 if((probes.get(String(req.user.id))||0)<=Date.now())return res.status(409).json({message:'Verify the live Cloudinary storage first.'});
 busy=true;
 try{const result=await applyResetBatch({db:db(),client:mongoose.connection.getClient(),BSON:mongoose.mongo.BSON,digest:req.body.digest,actor:String(req.user.id)});res.json(result);}
 catch(error){res.status(error?.message==='STALE_PREVIEW'?409:503).json({message:error?.message==='STALE_PREVIEW'?'Media changed since preview. Refresh and review again.':'Reset failed or database transaction unavailable. Review the inventory before retrying.'})}
 finally{busy=false}
});
export default router;
