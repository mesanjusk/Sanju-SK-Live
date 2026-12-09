import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Users from '../models/User.js';
import {verifyToken} from '../utils/authMiddleware.js';
import {isWorkspaceAccountActive} from '../utils/workspaceAuthentication.js';
const router=express.Router(),audience='sk-calendar',issuer='sk-digital-admin';
const secret=()=>process.env.JWT_SECRET;
async function currentAdmin(id){if(!mongoose.isValidObjectId(id))return null;const u=await Users.findById(id).select('role isActive').lean();return isWorkspaceAccountActive(u)&&u.role==='admin'?u:null}
router.post('/issue',verifyToken,async(req,res)=>{
 res.set('Cache-Control','no-store');
 try{if(req.user?.role!=='admin'||!await currentAdmin(req.user.id))return res.sendStatus(403);
 const exp=Math.min(Number(req.user.exp)||0,Math.floor(Date.now()/1000)+8*3600);
 if(exp<=Date.now()/1000)return res.sendStatus(401);
 const token=jwt.sign({purpose:'calendar-admin',exp},secret(),{algorithm:'HS256',audience,issuer,subject:String(req.user.id)});
 return res.json({token,expiresAt:exp*1000});
 }catch{return res.sendStatus(503)}
});
router.post('/verify',async(req,res)=>{
 res.set('Cache-Control','no-store');
 const token=req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
 if(!secret()||!token||token.length>4096)return res.sendStatus(401);
 let claims;try{claims=jwt.verify(token,secret(),{algorithms:['HS256'],audience,issuer});if(claims.purpose!=='calendar-admin')return res.sendStatus(401)}catch{return res.sendStatus(401)}
 try{if(!await currentAdmin(claims.sub))return res.sendStatus(403);return res.json({ok:true,expiresAt:claims.exp*1000})}catch{return res.sendStatus(503)}
});
export default router;
