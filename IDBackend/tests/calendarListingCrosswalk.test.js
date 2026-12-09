import assert from 'node:assert/strict';
import test from 'node:test';
import {formatKeys} from '../../modules/calendar/lib/formats.mjs';
import {
 CALENDAR_LISTING_REGISTRY_ID,calendarListingFormats,CalendarListingInputError,CalendarListingConflict,
 describeCalendarListingCrosswalk,parseCalendarListingCrosswalk,readCalendarListingCrosswalk,saveCalendarListingCrosswalk,
} from '../utils/calendarListingCrosswalk.js';

const a='0abcdef123456789abcdef01',b='1abcdef123456789abcdef01';
const list=[{_id:a,title:'Table cards',active:true,published:true},{_id:b,title:'Wall cards'}];
const draft=(version,format='table-3',listingId=a)=>({version,links:[{format,listingId}]});

function database(){
 let record=null;
 const writes=[];
 return {writes,collection:{
  async findOne(query){assert.equal(query._id,CALENDAR_LISTING_REGISTRY_ID);return record&&structuredClone(record);},
  async updateOne(filter,update,options){
   assert.equal(filter._id,CALENDAR_LISTING_REGISTRY_ID);
   assert.equal(options.upsert,filter.version===0);
   writes.push({filter,update,options});
   if(record?.version===filter.version){record={_id:filter._id,...structuredClone(update.$set)};return {matchedCount:1,upsertedCount:0};}
   if(!options.upsert)return {matchedCount:0,upsertedCount:0};
   if(record)throw Object.assign(new Error('existing _id'),{code:11000});
   record={_id:filter._id,...structuredClone(update.$set)};
   return {matchedCount:0,upsertedCount:1};
  },
 }};
}
const save=(db,state,listings=list)=>saveCalendarListingCrosswalk({collection:db.collection,state,listings,actorId:'admin'});

test('missing registry is unlinked without a write; format keys exactly match Calendar native source',async()=>{
 const db=database();
 assert.deepEqual(calendarListingFormats,formatKeys);
 assert.deepEqual(await readCalendarListingCrosswalk(db.collection),{version:0,links:[]});
 assert.equal(db.writes.length,0);
});

test('rejects duplicate formats and duplicate canonical listing IDs, unknown/center types and unsafe inputs',()=>{
 for(const state of [
  {version:0,links:[...draft(0).links,{format:'table-3',listingId:b}]},
  {version:0,links:[...draft(0).links,{format:'wall-6',listingId:a.toUpperCase()}]},
  draft(0,'product',b),draft(0,'wall-3',b+'x'),draft('0'),
  {...draft(0),customer:'private'},
  {version:0,links:[{format:'table-3',listingId:a,price:2}]},
 ])assert.throws(()=>parseCalendarListingCrosswalk(state),CalendarListingInputError);
 assert.deepEqual(parseCalendarListingCrosswalk(draft(0,'table-3',a.toUpperCase())),draft(0));
});

test('writes one config document, rejects concurrent creation and stale updates, and supports unlink',async()=>{
 const db=database();
 const [first,competing]=await Promise.allSettled([save(db,draft(0)),save(db,draft(0,'wall-6',b))]);
 assert.equal(first.status,'fulfilled');
 assert.equal(competing.status,'rejected');
 assert.ok(competing.reason instanceof CalendarListingConflict);
 await assert.rejects(save(db,draft(0,'table-6',b)),CalendarListingConflict);
 assert.deepEqual(await readCalendarListingCrosswalk(db.collection),draft(1));
 assert.deepEqual(db.writes[0].update.$set.links,draft(0).links);
 assert.deepEqual(await save(db,{version:1,links:[]}),{version:2,links:[]});
});

test('does not persist stale/deleted or unpublished storefront products and does not auto-repair them',async()=>{
 const db=database();
 for(const items of [[],[{...list[0],active:false}],[{...list[0],published:false}]]){
  await assert.rejects(save(db,draft(0),items),CalendarListingInputError);
 }
 assert.equal(db.writes.length,0);
 assert.deepEqual(describeCalendarListingCrosswalk(draft(1),[]),{version:1,links:[{format:'table-3',listingId:a,listing:null}]});
 assert.deepEqual(describeCalendarListingCrosswalk(draft(1),list),{version:1,links:[
  {format:'table-3',listingId:a,listing:{id:a,title:'Table cards'}},
 ]});
});
