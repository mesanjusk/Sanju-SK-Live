import {classifyUrl,binaryBytes} from './mediaMigrationInventory.js';

// [] marks an array traversed one level. Only these projected leaves may be read.
const entries = (visibility, urls=[], ids=[], binary=[]) => ({visibility, urls, ids, binary});
export const scopes = {
  library: {
    assets: entries('mixed',['originalUrl']),
    listings: entries('public',['images[]','displayMedia[].url','templateMedia[].url'],['imageAssetIds[]']),
    images: entries('public',['url'],['assetId','public_id']),
    videos: entries('public',['videoUrl','posterUrl'],['assetId','cloudinaryPublicId']),
    banners: entries('public',['imageUrl'],['assetId','public_id']),
  },
  print: {
    print_templates: entries('public',['template.pages[].background']),
    print_template_revisions: entries('staff',['template.pages[].background']),
    commerceorders: entries('customer',['artworkPreviewUrl','printDesign.template.pages[].background','originalPrintDesign.template.pages[].background']),
  },
  calendar: {
    calendar_artwork: entries('workspace',[],['originalAssetId','previewAssetId'],['data','preview']),
    calendar_products: entries('workspace',[],['imageAssetId'],['image']),
    centers: entries('customer',['details.logo','wallDetails.logo'],['details.logoAssetId','wallDetails.logoAssetId']),
    calendar_orders: entries('customer',['details.logo'],['details.logoAssetId']),
  },
  invitationCatalog: {
    einvite_themes: entries('public',[
      'previewImage','revealVideoUrl','decorAssets.sectionImages.*',
      'decorAssets.musicUrl','decorAssets.revealVideoWebmUrl','decorAssets.revealVideoPosterUrl',
    ],['decorAssets.revealAssetId']),
    einvite_templates: entries('public',['previewImage','pages[].backgroundImageUrl']),
    einvite_theme_colorways: entries('public',['previewImage']),
    einvite_theme_content_items: entries('public',['previewImage']),
    einvite_theme_library_assets: entries('public',['url','thumbnailUrl']),
    einvite_music_tracks: entries('public',['url']),
    einvite_video_templates: entries('public',['previewImage']),
  },
  invitationPersonal: {
    einvite_invitations: entries('customer',['bridePhoto','groomPhoto','ogImageUrl','customMusicUrl','introVideoMp4Url','introVideoWebmUrl','introVideoPosterUrl'],['introVideoPublicId']),
    einvite_media: entries('customer',['url','blurDataUrl'],['cloudinaryId']),
    einvite_family_members: entries('customer',['photo']),
    einvite_invitation_videos: entries('customer',['videoUrl']),
  },
};

const ARRAY_CAP = 100;
const blank = () => ({references:0,malformed:0,truncatedArrays:0,classes:{}});
function visit(value, parts, i, stats, onLeaf){
  if(value == null || value === '') return;
  if(i === parts.length){onLeaf(value);return;}
  if(typeof value !== 'object' || Array.isArray(value)){stats.malformed++;return;}
  if(parts[i]==='*'){
    let count=0;
    for(const key in value){
      if(!Object.hasOwn(value,key)) continue;
      if(count++===ARRAY_CAP){stats.truncatedArrays++;break;}
      visit(value[key],parts,i+1,stats,onLeaf);
    }
    return;
  }
  const part = parts[i], array = part.endsWith('[]'), key = array ? part.slice(0,-2) : part;
  const next = value[key];
  if(next == null || next === '') return;
  if(!array){visit(next,parts,i+1,stats,onLeaf);return;}
  if(!Array.isArray(next)){stats.malformed++;return;}
  if(next.length > ARRAY_CAP) stats.truncatedArrays++;
  for(let j=0;j<Math.min(next.length,ARRAY_CAP);j++) visit(next[j],parts,i+1,stats,onLeaf);
}
function kind(value,type,cloudName){
  if(type==='urls') return classifyUrl(value,cloudName);
  if(type==='ids') return typeof value==='string' && value.trim() ? 'identifier' : 'unsupported';
  // BSON Binary.length() gives the byte length without copying buffer content.
  if(value?._bsontype==='Binary') return value.length()>0 ? 'binary' : 'unsupported';
  return binaryBytes(value)?.byteLength ? 'binary' : 'unsupported';
}
export async function collectDependencies(db,{scope,limit,cloudName}){
  if(!Object.hasOwn(scopes,scope) || !Number.isInteger(limit) || limit<1 || limit>250 || !/^[a-z0-9_-]+$/i.test(cloudName||''))
    throw Error('Invalid inventory configuration.');
  const out = {scope,limitPerCollection:limit,readOnly:true,disposition:'not-assessed',collections:{}};
  for(const [collection,spec] of Object.entries(scopes[scope])){
    const keys = ['urls','ids','binary'];
    const report = {visibilityContext:spec.visibility,coverage:'projected-fields-only',records:0,limitReached:false,fields:{}};
    out.collections[collection]=report;
    const projection = {_id:0};
    for(const type of keys) for(const path of spec[type]){
      projection[path.replaceAll('[]','').replace(/\.\*$/,'')]=1;
      report.fields[path]=blank();
    }
    // _id is used only for stable bounded reads; it is excluded from results.
    const cursor = db.collection(collection).find({}, {projection,sort:{_id:1},hint:{_id:1},limit:limit+1,maxTimeMS:5000,batchSize:1});
    try {
      for await(const row of cursor){
        if(report.records===limit){report.limitReached=true;break;}
        report.records++;
        for(const type of keys) for(const path of spec[type]){
          const stats=report.fields[path];
          visit(row,path.split('.'),0,stats,value=>{
            stats.references++;
            const cls=kind(value,type,cloudName);
            stats.classes[cls]=(stats.classes[cls]||0)+1;
          });
        }
      }
    } finally { await cursor.close(); }
  }
  return out;
}
