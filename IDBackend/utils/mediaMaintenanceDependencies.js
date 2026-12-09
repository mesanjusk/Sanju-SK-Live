import {collectDependencies,scopes} from './mediaDependencyInventory.mjs';

const DEFAULT_SAMPLE_LIMIT=50;
// Legacy artwork fields may hold multi-megabyte BSON blobs.
const CALENDAR_SAMPLE_LIMIT=5;
const CACHE_MS=120_000;
const RETRY_SECONDS=15;
const allowedDatabases=new Set(['sanjusk_fresh','sanjusk']);

export async function findActiveInventoryAdmin(users,objectId){
 return Boolean(await users.findOne({_id:objectId,role:'admin',$or:[{isActive:true},{isActive:{$exists:false}}]},
  {projection:{_id:1},maxTimeMS:3000}));
}

export function createDependencyInventoryHandler({connection,lookupAdmin,expectedDatabase,cloudName,collect=collectDependencies,now=Date.now}){
 const cache=new Map();
 let active=false;
 let blockedUntil=0;
 let lastDatabase,lastCloud;
 return async (req,res)=>{
  res.set('Cache-Control','private, no-store');
  const {scope}=req.query;
  if(req.method!=='GET')return res.status(405).end();
  if(typeof scope!=='string'||!Object.hasOwn(scopes,scope)||Object.keys(req.query).length!==1)
   return res.status(400).json({message:'Select one of the supported inventory areas.'});
  const {db,readyState}=connection;
  const expected=expectedDatabase(),cloud=cloudName();
  if(readyState!==1||!allowedDatabases.has(expected)||db?.databaseName!==expected||!(/^[a-z0-9_-]+$/i.test(cloud||'')))
   return res.status(503).json({message:'The configured media database is unavailable or could not be verified.'});
  try{
   // verifyToken reloads the account but has a legacy no-role fallback. Require
   // the explicit persisted admin role before reading an aggregate or its cache.
   if(req.user?.role!=='admin'||!await lookupAdmin(req.user.id,db))
    return res.status(403).json({message:'An active administrator account is required.'});
  }catch{return res.status(503).json({message:'Could not verify the administrator account.'});}
  if(lastDatabase!==db||lastCloud!==cloud){
   cache.clear();
   lastDatabase=db;lastCloud=cloud;
  }
  const current=now(),found=cache.get(scope);
  if(found?.expiresAt>current)return res.json({...found.report,cached:true});
  if(active||blockedUntil>current){
   res.set('Retry-After',String(RETRY_SECONDS));
   return res.status(429).json({message:'An inventory scan is already running or cooling down. Try again shortly.'});
  }
  active=true;
  try{
   const sample=await collect(db,{scope,limit:scope==='calendar'?CALENDAR_SAMPLE_LIMIT:DEFAULT_SAMPLE_LIMIT,cloudName:cloud});
   // Discard results if the connection/configuration changed mid-scan.
   if(connection.readyState!==1||connection.db!==db||expectedDatabase()!==expected||cloudName()!==cloud)
    throw Error('Inventory connection changed.');
   const finished=now();
   const report={...sample,database:expected,sampledAt:new Date(finished).toISOString(),partial:true};
   cache.set(scope,{report,expiresAt:finished+CACHE_MS});
   return res.json({...report,cached:false});
  }catch{
   blockedUntil=now()+RETRY_SECONDS*1000;
   res.set('Retry-After',String(RETRY_SECONDS));
   return res.status(503).json({message:'The read-only inventory could not finish. Try again shortly.'});
  }finally{active=false;}
 };
}
