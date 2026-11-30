import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {MongoClient,BSON} from 'mongodb';
import {runCopy} from '../lib/migration-copy.mjs';
const require=createRequire(import.meta.url);
const port=String(process.env.PORT||'10000');
const child=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'start','-H','0.0.0.0','-p',port],{stdio:'inherit',env:process.env});
child.on('error',()=>{console.error('Calendar server startup failed');process.exit(1)});
child.on('exit',(code)=>process.exit(code??1));
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>child.kill(signal));
if(process.env.SK_MIGRATION_COPY==='1'){
 const run=async()=>{
  let ready=false;
  for(let attempt=0;attempt<60;attempt++){
   try{const r=await fetch('http://127.0.0.1:'+port+'/',{signal:AbortSignal.timeout(3000)});if(r.ok){ready=true;break}}catch{}
   await new Promise(r=>setTimeout(r,1000));
  }
  if(!ready){console.error('SK_MIGRATION_BLOCKED calendar server not ready');return}
  let source;
  try{source=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000,maxPoolSize:3});await source.connect();await runCopy({source:source.db(process.env.MONGODB_DB||'sk_calendar'),clientClass:MongoClient,EJSON:BSON.EJSON,owner:'calendar'});}
  catch(e){console.error('SK_MIGRATION_BLOCKED calendar source unavailable '+e.name);}
  finally{await source?.close().catch(()=>{});}
 };
 void run().catch(()=>console.error('SK_MIGRATION_BLOCKED calendar initialization'));
}
