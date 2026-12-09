const targets = Object.freeze({fresh:'sanjusk_fresh',embedded:'sanjusk'});

export function hasProductUuidIndex(indexes) {
 return indexes.some(index=>{
  const key=index?.key??{},partial=index?.partialFilterExpression??{},type=partial.productUuid??{};
  return index?.name==='listing_product_uuid_unique'&&index.unique===true&&
   Object.keys(key).length===1&&key.productUuid===1&&
   Object.keys(partial).length===1&&Object.keys(type).length===1&&type.$type==='string';
 });
}

export function createProductUuidReadinessHandler({connection,lookupAdmin,runtime}){
 let pending;
 return async (req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(req.method!=='GET')return res.status(405).end();
  if(req.user?.role!=='admin')return res.sendStatus(403);
  if(Object.keys(req.query).length)return res.status(400).json({message:'This check takes no input.'});

  const config={...runtime()},db=connection.db;
  const expected=Object.hasOwn(targets,config.mode)?targets[config.mode]:null;
  const matches=()=>Boolean(expected&&connection.readyState===1&&connection.db===db&&
   db?.databaseName===expected&&config.database===expected&&
   runtime().mode===config.mode&&runtime().database===expected);
  if(!matches())return res.status(503).json({target:'unverified',index:'unchecked',runtimeRead:'unchecked'});

  try{
   if(!await lookupAdmin(req.user.id,db))return res.sendStatus(403);
  }catch{return res.status(503).json({message:'Could not verify the administrator account.'});}
  if(!matches())return res.status(503).json({target:'unverified',index:'unchecked',runtimeRead:'unchecked'});

  if(!pending||pending.db!==db){
   const current={db};
   current.result=Promise.resolve().then(async()=>{
    try{
     const indexes=await db.collection('listings').listIndexes({maxTimeMS:3000}).toArray();
     return {index:hasProductUuidIndex(indexes)?'ready':'missing-or-mismatched',runtimeRead:'verified'};
    }catch(error){
     const denied=error?.code===13||error?.codeName==='Unauthorized';
     // NamespaceNotFound is reported as not ready but does not establish a healthy collection.
     return {index:'unchecked',runtimeRead:denied?'denied':'unavailable'};
    }
   }).finally(()=>{if(pending===current)pending=null;});
   pending=current;
  }
  const report=await pending.result;
  if(!matches())return res.status(503).json({target:'unverified',index:'unchecked',runtimeRead:'unchecked'});
  return res.json({target:'verified',mode:config.mode,...report});
 };
}
