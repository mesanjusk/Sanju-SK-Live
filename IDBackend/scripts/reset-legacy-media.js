import mongoose from 'mongoose';
import 'dotenv/config';
import {assertDatabaseName} from '../utils/mediaMigrationInventory.js';
import {resetLegacyMedia} from '../utils/resetLegacyMedia.js';
const [mode,action,confirmation,...rest]=process.argv.slice(2);
const apply=action==='--apply';
if(!['--fresh','--embedded'].includes(mode)||!['--preview','--apply'].includes(action)||rest.length||(apply?confirmation!=='DELETE-REPLACEABLE-LEGACY-MEDIA':confirmation!==undefined)){
 console.error('Usage: node scripts/reset-legacy-media.js --fresh|--embedded --preview OR --apply DELETE-REPLACEABLE-LEGACY-MEDIA');process.exit(2);
}
const expected=mode==='--fresh'?'sanjusk_fresh':'sanjusk',uri=mode==='--fresh'?process.env.SK_FRESH_DATABASE_URI:process.env.SK_SHARED_DATABASE_URI;
let client;
try{
 if(apply&&(!process.env.CLOUDINARY_CLOUD_NAME||!process.env.CLOUDINARY_API_KEY||!process.env.CLOUDINARY_API_SECRET))throw Error('Cloudinary credentials required before reset');
 const {MongoClient}=mongoose.mongo;assertDatabaseName(uri,expected,MongoClient);
 client=new MongoClient(uri,{serverSelectionTimeoutMS:10000,maxPoolSize:2});await client.connect();
 console.log(JSON.stringify(await resetLegacyMedia(client.db(expected),{apply}),null,2));
}catch(error){console.error('Reset failed ('+String(error?.name||'Error')+'). Check configuration and database access; rerun preview before continuing.');process.exitCode=1}
finally{if(client)await client.close()}
