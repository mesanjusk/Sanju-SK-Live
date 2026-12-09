import express from 'express';
import mongoose from 'mongoose';
import Listing from '../models/Listing.js';
import {verifyToken} from '../utils/authMiddleware.js';
import {
 CalendarListingInputError,CalendarListingConflict,describeCalendarListingCrosswalk,
 parseCalendarListingCrosswalk,readCalendarListingCrosswalk,saveCalendarListingCrosswalk,
} from '../utils/calendarListingCrosswalk.js';

const router=express.Router();
const collection=()=>mongoose.connection.db.collection('catalogue_link_settings');
function admin(req,res,next){
 res.set('Cache-Control','private, no-store');
 const allowed=()=>req.user?.role==='admin'?next():res.status(403).json({error:'Only workspace administrators can manage Calendar catalogue links.'});
 // Listing writes have already been authenticated by the store app; reads use the same fresh verifier here.
 return req.user?allowed():verifyToken(req,res,allowed);
}
async function linkedListings(links){
 const ids=links.map(link=>link.listingId);
 return ids.length ? Listing.find({_id:{$in:ids},active:{$ne:false},published:{$ne:false}})
  .select('_id title active published').lean().maxTimeMS(4000) : [];
}
router.get('/',admin,async(_req,res)=>{
 try{
  const state=await readCalendarListingCrosswalk(collection());
  return res.json(describeCalendarListingCrosswalk(state,await linkedListings(state.links)));
 }catch{
  return res.status(503).json({error:'Calendar catalogue links temporarily unavailable.'});
 }
});
router.put('/',admin,async(req,res)=>{
 try{
  const state=parseCalendarListingCrosswalk(req.body);
  const listings=await linkedListings(state.links);
  const saved=await saveCalendarListingCrosswalk({collection:collection(),state,listings,actorId:String(req.user.id)});
  return res.json(describeCalendarListingCrosswalk(saved,listings));
 }catch(e){
  if(e instanceof CalendarListingInputError)return res.status(422).json({error:e.message});
  if(e instanceof CalendarListingConflict)return res.status(409).json({error:e.message});
  return res.status(503).json({error:'Calendar catalogue link update could not be confirmed.'});
 }
});
export default router;
