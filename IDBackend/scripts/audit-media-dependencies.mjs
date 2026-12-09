// Run manually using a separately authorized read-only database account.
import mongoose from 'mongoose';
import {assertDatabaseName} from '../utils/mediaMigrationInventory.js';
import {collectDependencies,scopes} from '../utils/mediaDependencyInventory.mjs';

const [database,scope,count,...extra]=process.argv.slice(2);
const cloudName=process.env.CLOUDINARY_CLOUD_NAME;
if(extra.length || !['sanjusk','sanjusk_fresh'].includes(database) || !Object.hasOwn(scopes,scope)
  || !/^(?:[1-9][0-9]?)$|^(?:1[0-9]{2}|2[0-4][0-9]|250)$/.test(count||'')
  || !/^[a-z0-9_-]+$/i.test(cloudName||'')){
  console.error('Usage: node scripts/audit-media-dependencies.mjs sanjusk|sanjusk_fresh library|print|calendar|invitationCatalog|invitationPersonal 1..250');
  process.exitCode=2;
} else {
  const uri=process.env.SK_MEDIA_AUDIT_READ_ONLY_URI;
  const {MongoClient}=mongoose.mongo;
  let client;
  try {
    assertDatabaseName(uri,database,MongoClient);
    client=new MongoClient(uri,{serverSelectionTimeoutMS:5000,connectTimeoutMS:5000,socketTimeoutMS:10000,maxPoolSize:1});
    await client.connect();
    const report=await collectDependencies(client.db(database),{scope,limit:Number(count),cloudName});
    console.log(JSON.stringify(report,null,2));
  } catch {
    // Driver text may contain endpoints or credentials.
    console.error('Media dependency inventory failed. Check the explicit database name and read-only access.');
    process.exitCode=1;
  } finally {
    if(client) await client.close().catch(()=>{process.exitCode=1;});
  }
}
