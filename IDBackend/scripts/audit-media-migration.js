// Read-only, aggregate inventory. Run from IDBackend with the same production
// environment as the selected runtime. No customer IDs, raw URLs or credentials are printed.
import mongoose from 'mongoose';
import {inventoryCounter,logoBytes,classifyUrl,assertDatabaseName} from '../utils/mediaMigrationInventory.js';
import 'dotenv/config';
const mode=process.argv[2];
if(!['--fresh','--embedded'].includes(mode)||process.argv.length!==3){
  console.error('Usage: node scripts/audit-media-migration.js --fresh|--embedded');
  process.exit(2);
}
const expected=mode==='--fresh'?'sanjusk_fresh':'sanjusk';
const uri=mode==='--fresh'?process.env.SK_FRESH_DATABASE_URI:process.env.SK_SHARED_DATABASE_URI;
const cloudName=process.env.CLOUDINARY_CLOUD_NAME;
const {MongoClient}=mongoose.mongo;
let client;
try {
  if(!cloudName)throw Error('Cloudinary account configuration required.');
  assertDatabaseName(uri,expected,MongoClient);
  client=new MongoClient(uri,{serverSelectionTimeoutMS:10000,connectTimeoutMS:10000,maxPoolSize:2});
  await client.connect();
  const db=client.db(expected);
  const report={database:expected,mode:'read-only',generatedAt:new Date().toISOString(),binary:{},urls:{},collectionCounts:{},notes:['No remote URL reachability or Cloudinary byte verification is performed.','Duplicate counts are exact hashes within each scope; public/private data is never deduplicated across scopes.','Nested PDF/template design media and static files require additional inventory.']};
  const known=new Set((await db.listCollections({},{nameOnly:true}).toArray()).map(c=>c.name));
  const collections=['assets','listings','images','videos','banners','calendar_artwork','calendar_products','centers','calendar_orders','print_templates','commerceorders','einvite_media','einvite_themes','einvite_templates','einvite_theme_colorways','einvite_theme_library_assets','einvite_invitations','einvite_music_tracks','einvite_video_templates'];
  for(const name of collections)report.collectionCounts[name]=known.has(name)?await db.collection(name).countDocuments({},{maxTimeMS:30000}):null;
  for(const [name,fields] of [['calendar_artwork',['data','preview']],['calendar_products',['image']],['centers',['details.logo','wallDetails.logo']]]){
    const stats=inventoryCounter();
    if(known.has(name)){
      const projection=Object.fromEntries(fields.map(k=>[k,1]));
      if(name==='calendar_artwork')projection.scope=1;
      for await (const row of db.collection(name).find({},{projection,batchSize:1})){
        stats.counts.records++;
        for(const field of fields){
          const value=field.split('.').reduce((v,k)=>v?.[k],row);
          const scope=name==='calendar_artwork'?String(row.scope||'unknown'):name==='centers'?String(row._id):'calendar-products';
          if(name==='centers')stats.add(value,scope,logoBytes);else stats.add(value,scope);
        }
      }
    }
    report.binary[name]=stats.counts;
  }
  const urlFields={listings:['images'],images:['url'],videos:['videoUrl','posterUrl'],assets:['originalUrl'],einvite_media:['url'],einvite_themes:['previewImage','revealVideoUrl'],einvite_templates:['previewImage'],einvite_theme_colorways:['previewImage'],einvite_theme_library_assets:['url','thumbnailUrl'],einvite_invitations:['bridePhoto','groomPhoto','ogImageUrl','customMusicUrl','introVideoMp4Url','introVideoWebmUrl','introVideoPosterUrl'],einvite_music_tracks:['url'],einvite_video_templates:['previewImage']};
  for(const [name,fields] of Object.entries(urlFields)){
    const counts={records:0,values:0};
    if(known.has(name))for await(const row of db.collection(name).find({},{projection:Object.fromEntries(fields.map(k=>[k,1])),batchSize:50})){
      counts.records++;
      for(const field of fields)for(const value of Array.isArray(row[field])?row[field]:[row[field]]){
        if(!value)continue;
        counts.values++;
        const key=classifyUrl(value,cloudName);counts[key]=(counts[key]||0)+1;
      }
    }
    report.urls[name]=counts;
  }
  console.log(JSON.stringify(report,null,2));
} catch(error){
  // Driver errors can embed credentials or endpoints. Never print raw errors.
  console.error('Media inventory failed ('+String(error?.name||'Error')+'). Check explicit database selection, read access and configuration.');
  process.exitCode=1;
} finally {if(client)await client.close();}
