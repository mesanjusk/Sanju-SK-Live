import {createHash} from 'node:crypto';
import {refuseInSharedMode} from './collectionPrefix.mjs';
const TARGET_DB='sanjusk', META='__sk_migration_manifest';
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
export const fingerprint=(doc,EJSON)=>createHash('sha256').update(JSON.stringify(stable(JSON.parse(EJSON.stringify(doc,{relaxed:false}))))).digest('hex');
const opts={promoteValues:false,promoteLongs:false,batchSize:2};
const safeName=n=>typeof n==='string'&&/^[a-zA-Z0-9_.-]{1,120}$/.test(n)&&!n.startsWith('system.')&&n!==META;
export const migrationOwners = ['website', 'calendar', 'einvite'];
export const destinationCollection = (owner, collection) => owner === 'einvite' ? 'einvite_' + collection : collection;

export async function planCopy({source,target,owner}){
 if(target.databaseName!==TARGET_DB||!migrationOwners.includes(owner))throw new Error('Invalid migration destination');
 const metadata=target.collection(META);
 const collections=(await source.listCollections({}, {nameOnly:false}).toArray()).filter(c=>!c.name.startsWith('system.'));
 if(collections.some(c=>!safeName(c.name)||!safeName(destinationCollection(owner,c.name))||c.type!=='collection'||c.options?.timeseries||c.options?.capped||c.options?.encryptedFields))throw new Error('Unsupported source collection; manual review required');
 // Refuse collisions before any collection writes; never take over an unrelated existing collection.
 for(const c of collections){
  const name=destinationCollection(owner,c.name),claim=await metadata.findOne({_id:name}),exists=await target.listCollections({name},{nameOnly:true}).hasNext();
  if(claim&&claim.owner!==owner)throw new Error('Collection ownership conflict');
  if(!claim&&exists)throw new Error('Destination contains an unclaimed collection');
 }
 return collections;
}

export async function copyDatabase({source,target,owner,EJSON,log=console.log}){
 const collections=await planCopy({source,target,owner});
 const metadata=target.collection(META);
 const summary=[];
 for(const c of collections){
  const name=destinationCollection(owner,c.name),src=source.collection(c.name),dest=target.collection(name);
  await metadata.updateOne({_id:name},{$setOnInsert:{owner,createdAt:new Date()}},{upsert:true});
  if((await metadata.findOne({_id:name})).owner!==owner)throw new Error('Collection ownership conflict');
  if(!await target.listCollections({name},{nameOnly:true}).hasNext()){
   const options=Object.fromEntries(Object.entries(c.options||{}).filter(([k])=>['validator','validationLevel','validationAction','collation'].includes(k)));
   await target.createCollection(name,options);
  }
  const initial=await src.countDocuments();let copied=0,matched=0,scanned=0;
  for await(const doc of src.find({},opts)){
   if(doc._id===undefined)throw new Error('Missing source ID');
   const existing=await dest.findOne({_id:doc._id},opts);
   if(existing){if(fingerprint(existing,EJSON)!==fingerprint(doc,EJSON))throw new Error('Document conflict; no overwrites performed');matched++;}
   else{await dest.insertOne(doc);copied++;}
   scanned++;
  }
  for(const index of await src.indexes()){
   if(index.name==='_id_')continue;
   const {key,v,ns,background,...options}=index;
   // No index removal or replacement. Existing conflicting indexes stop the transfer.
   await dest.createIndex(key,options);
  }
  const finalCount=await src.countDocuments(),destinationCount=await dest.countDocuments();
  if(initial!==scanned||scanned!==finalCount||finalCount!==destinationCount)throw new Error('Collection counts changed; final reconciliation required');
  let verified=0;
  for await(const doc of src.find({},opts)){
   const actual=await dest.findOne({_id:doc._id},opts);
   if(!actual||fingerprint(doc,EJSON)!==fingerprint(actual,EJSON))throw new Error('Source changed during verification');
   verified++;
  }
  if(verified!==finalCount||await src.countDocuments()!==finalCount||await dest.countDocuments()!==finalCount)throw new Error('Counts changed during verification');
  await metadata.updateOne({_id:name,owner},{$set:{verifiedAt:new Date(),count:verified,state:'snapshot_verified'}});
  summary.push({collection:name,copied,matched,verified});
  log('SK_MIGRATION_COLLECTION '+JSON.stringify(summary.at(-1)));
 }
 return summary;
}
export async function copySnapshot(options) {
 const summary=await copyDatabase(options);
 const {target, owner}=options;
 await target.collection(META).updateOne(
  {_id:'snapshot:'+owner},
  {$set:{state:'snapshot_verified',verifiedAt:new Date(),summary}},
  {upsert:true},
 );
 return summary;
}

export async function runCopy({source,clientClass,EJSON,owner}){
 refuseInSharedMode('Legacy migration copy');
 if(process.env.SK_MIGRATION_COPY!=='1')return;
 const uri=process.env.SK_MIGRATION_TARGET_URI;
 if(!uri){console.error('SK_MIGRATION_BLOCKED target not configured');return;}
 let connection;
 try{
  connection=new clientClass(uri,{serverSelectionTimeoutMS:15000,connectTimeoutMS:15000,maxPoolSize:3});
  await connection.connect();const target=connection.db(TARGET_DB);await target.command({ping:1});
  const previous=await target.collection(META).findOne({_id:'snapshot:'+owner});
  if(previous?.state==='snapshot_verified'){console.log('SK_MIGRATION_ALREADY_VERIFIED '+owner);return;}
  const summary=await copySnapshot({source,target,owner,EJSON});
  console.log('SK_MIGRATION_COMPLETE '+JSON.stringify({owner,collections:summary.length,documents:summary.reduce((n,c)=>n+c.verified,0)}));
 }catch(e){console.error('SK_MIGRATION_BLOCKED '+JSON.stringify({owner,name:e.name,code:e.code||null,reason:['Invalid migration destination','Unsupported source collection; manual review required','Collection ownership conflict','Destination contains an unclaimed collection','Missing source ID','Document conflict; no overwrites performed','Collection counts changed; final reconciliation required','Source changed during verification','Counts changed during verification'].includes(e.message)?e.message:'Database operation failed; inspect network access, quota and permissions'}));}
 finally{await connection?.close().catch(()=>{});}
}
