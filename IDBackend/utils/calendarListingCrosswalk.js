// Catalogue identity only. Combine one native format with one storefront Listing
// by explicit admin choice, never by name, price, or centre/customer data.
export const CALENDAR_LISTING_REGISTRY_ID='calendar-listing-crosswalk-v1';
export const calendarListingFormats=Object.freeze(['table-3','table-6','wall-3','wall-6']);
const isId=value=>typeof value==='string'&&/^[a-f0-9]{24}$/.test(value);

export class CalendarListingInputError extends Error {}
export class CalendarListingConflict extends Error {}

export function parseCalendarListingCrosswalk(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['version','links'].includes(key))||
    !Number.isSafeInteger(body.version)||body.version<0||body.version>Number.MAX_SAFE_INTEGER||
    !Array.isArray(body.links)||body.links.length>calendarListingFormats.length){
  throw new CalendarListingInputError('Choose a valid Calendar catalogue revision and up to four links.');
 }
 const formats=new Set(), ids=new Set();
 const links=body.links.map(link=>{
  if(!link||typeof link!=='object'||Array.isArray(link)||Object.keys(link).some(key=>!['format','listingId'].includes(key))||
     !calendarListingFormats.includes(link.format)||typeof link.listingId!=='string'||!isId(link.listingId.toLowerCase())){
   throw new CalendarListingInputError('Choose a supported Calendar format and an existing product ID.');
  }
  const listingId=link.listingId.toLowerCase();
  if(formats.has(link.format)||ids.has(listingId))throw new CalendarListingInputError('Each Calendar format and storefront product can be linked only once.');
  formats.add(link.format);ids.add(listingId);
  return {format:link.format,listingId};
 }).sort((a,b)=>calendarListingFormats.indexOf(a.format)-calendarListingFormats.indexOf(b.format));
 return {version:body.version,links};
}

export async function readCalendarListingCrosswalk(collection){
 const record=await collection.findOne({_id:CALENDAR_LISTING_REGISTRY_ID},{projection:{version:1,links:1},maxTimeMS:4000});
 return record?parseCalendarListingCrosswalk({version:record.version,links:record.links}):{version:0,links:[]};
}

export function describeCalendarListingCrosswalk(state,listings){
 const available=new Map(listings.filter(row=>row&&isId(String(row._id))&&row.active!==false&&row.published!==false)
  .map(row=>[String(row._id),{id:String(row._id),title:typeof row.title==='string'?row.title.slice(0,200):'Untitled product'}]));
 return {version:state.version,links:state.links.map(link=>({...link,listing:available.get(link.listingId)??null}))};
}

export async function saveCalendarListingCrosswalk({collection,state,listings,actorId,now=new Date()}){
 const verified=parseCalendarListingCrosswalk(state);
 if(describeCalendarListingCrosswalk(verified,listings).links.some(link=>!link.listing)){
  throw new CalendarListingInputError('Remove or replace any links to missing, disabled, or unpublished storefront products.');
 }
 if(verified.version===Number.MAX_SAFE_INTEGER)throw new CalendarListingConflict('Calendar registry revision exhausted. No links were changed.');
 const version=verified.version+1;
 try{
  // Centralize uniqueness in one atomic, revision-checked write across all four slots.
  // A conflicting first save attempts the same unique Mongo _id and is rejected.
  const result=await collection.updateOne({_id:CALENDAR_LISTING_REGISTRY_ID,version:verified.version},
   {$set:{version,links:verified.links,updatedBy:actorId,updatedAt:now}},
   {upsert:verified.version===0,maxTimeMS:4000});
  if(result.matchedCount!==1&&result.upsertedCount!==1)throw new CalendarListingConflict('Calendar links changed. Reload before saving.');
 }catch(error){
  if(error?.code===11000)throw new CalendarListingConflict('Calendar links changed. Reload before saving.');
  throw error;
 }
 return {version,links:verified.links};
}
