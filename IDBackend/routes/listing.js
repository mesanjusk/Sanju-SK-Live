import express from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import cloudinary from '../utils/cloudinary.js';
import Listing from '../models/Listing.js';
import {canonicalProductUuid,verifyProductUuidIndex} from '../utils/productUuid.js';
import calendarListingCrosswalk from './calendarListingCrosswalk.js';
import {assetCollection,registerPublicUpload,registeredImageRefs} from '../utils/assetLibrary.js';
import Category from '../models/Category.js';
import Subcategory from '../models/Subcategory.js';
import {needsSeoEnrichment,createSeoPreview} from '../utils/enrichListingSeo.js';
import {bumpCatalogCacheRevision,readCatalogCacheRevision} from '../utils/catalogCacheRevision.js';
import {invalidateGoogleMerchantFeed} from '../utils/googleMerchantCache.js';
import {listingSearchIndexable,parseSearchVisibilityUpdate,searchIndexFilter,searchVisibilityExpectation,withSeoSlug} from '../utils/productSeo.js';
import {parseListingPage} from '../utils/listingPagination.js';
import {CloudinaryStorage} from '../utils/cloudinaryStorage.js';
import {planImageReplacement,isSupportedImage} from '../utils/imageReplacement.js';
import {listingImageCompareAndSet,planProductLibraryAttachment} from '../utils/productAssetUsage.js';
import {verifyToken} from '../utils/authMiddleware.js';
import {masterRevisionFilter,parseProductMaster,productMasterUpdate,productMasterView,publicQuoteOptions,ProductMasterInputError} from '../utils/productMaster.js';

const router=express.Router();
const upload=multer({storage:new CloudinaryStorage({cloudinary,params:{
 folder:'sk-listings',allowed_formats:['jpg','jpeg','png','webp'],
 resource_type:'image'
},includeUploadMetadata:true}),limits:{fileSize:10*1024*1024,files:4,fields:30,fieldSize:65536}});
const cache=new Map(),TTL=90000,STALE=86400000,LIMIT=50;
const invalidate=()=>{cache.clear();invalidateGoogleMerchantFeed();};
let observedCatalogRevision=null;
async function ensureCatalogVersion(){
 const revision=await readCatalogCacheRevision();
 if(observedCatalogRevision!==revision){observedCatalogRevision=revision;invalidate();}
}
export async function afterCatalogWrite(){
 invalidate();
 try{observedCatalogRevision=await bumpCatalogCacheRevision();}
 catch(error){console.error('Catalog revision bump failed after successful mutation',error);}
}
const categoryName=async(id,model)=>{
 if(!mongoose.isValidObjectId(id))return String(id||'');
 const row=await model.findById(id).select('name').lean().maxTimeMS(4000);
 return row?.name||'';
};
async function enrichNewListing(p){
 if(!needsSeoEnrichment({...p.toObject(),slug:'new-product'}))return;
 const [category,subcategory]=await Promise.all([
  categoryName(p.category,Category),categoryName(p.subcategory,Subcategory)
 ]);
 const existing=await Listing.find({category:p.category}).select('_id title slug category originalTitle').lean().maxTimeMS(6000);
 const docs=[...existing,{...p.toObject(),slug:'new-product'}];
 const plan=createSeoPreview(docs,[{_id:p.category,name:category}],[{_id:p.subcategory,name:subcategory}]);
 const proposed=plan.find(r=>r.id===String(p._id));
 if(!proposed)return;
 p.originalTitle=p.title;
 p.originalDescription=p.description||'';
 p.originalSeoTitle=p.seoTitle||'';
 p.originalSeoDescription=p.seoDescription||'';
 p.title=proposed.afterTitle;
 if(proposed.changeDescription)p.description=proposed.afterDescription;
 if(proposed.changeSeoTitle)p.seoTitle=proposed.afterTitle;
 if(proposed.changeSeoDescription)p.seoDescription=proposed.afterDescription.slice(0,158).replace(/\s+\S*$/,'').trim();
 p.seoEnrichmentVersion='upload-v1';
 p.seoEnrichedAt=new Date();
}
function setCached(key,data){
 if(cache.size>=LIMIT)cache.delete(cache.keys().next().value);
 cache.set(key,{data,at:Date.now()});
}
const active={active:{$ne:false},published:{$ne:false}};
function imageList(req){
 const old=req.body.existingImages?JSON.parse(req.body.existingImages):[];
 return [...(Array.isArray(old)?old:[]),...(req.files||[]).map(f=>f.path)].slice(0,4);
}
function payload(req){
 const fields=['title','description','category','subcategory','religions','size','badge',
 'youtubeUrl','instagramUrl','seoTitle','seoDescription','seoKeywords','favorite',
 'material','customizationDetails'];
 const data=Object.fromEntries(fields.filter(k=>req.body[k]!==undefined).map(k=>[k,req.body[k]]));
 if(req.body.price!==undefined)data.price=Number(req.body.price)||0;
 if(req.body.quantityPricing!==undefined)data.quantityPricing=JSON.parse(req.body.quantityPricing||'[]');
 for(const key of ['active','published']){
  if(req.body[key]!==undefined)data[key]=req.body[key]===true||req.body[key]==='true';
 }
 data.images=imageList(req);
 return data;
}
async function registerListingFiles(req){
 for(const f of req.files||[])await registerPublicUpload(f.uploadMetadata,{name:f.originalname,source:'catalogue'});
}
async function requireFreshProductIndex(_req,res,next){
 if(process.env.SK_STORE_RUNTIME!=='fresh')return next();
 try{await verifyProductUuidIndex(Listing.collection);return next();}
 catch{return res.status(503).json({error:'Product storage needs initialization.'});}
}
router.post('/',requireFreshProductIndex,upload.array('images',4),async(req,res)=>{
 try {
  await registerListingFiles(req);
  const data=payload(req);data.imageAssetIds=await registeredImageRefs(data.images);
  const p=new Listing(data);
  // Only brand-new generic products are enriched. The listing model generates
  // the permanent slug once, from the final title, on initial validation.
  await enrichNewListing(p);
  await p.save();await afterCatalogWrite();
  res.status(201).json(p);
}
 catch(e){res.status(500).json({error:e.message});}
});
router.get('/',async(req,res)=>{
 // Explicit opt-in so existing admin and SEO API consumers keep array responses.
 // Only one bounded MongoDB page is read, never the full catalog.
 if(req.query.paged==='1'){
  const {page,limit,skip,filter,sort}=parseListingPage(req.query);
  try{
   const [total,items]=await Promise.all([
    Listing.countDocuments(filter).maxTimeMS(12000),
    Listing.find(filter)
     .select('_id productUuid title slug category subcategory description images imageUrl price quantityPricing size material badge seoTitle seoDescription createdAt updatedAt')
     .sort(sort).skip(skip).limit(limit).lean().maxTimeMS(12000)
   ]);
   res.set('Cache-Control','no-store');
   return res.json({
    items:items.map(withSeoSlug),page,pageSize:limit,total,
    hasMore:skip+items.length<total && items.length>0,
    nextPage:skip+items.length<total && items.length>0?page+1:null
   });
  }catch(error){
   console.error('Paginated listing query failed',error);
   return res.set('Cache-Control','no-store').set('Retry-After','30')
    .status(503).json({error:'Catalog temporarily unavailable'});
  }
 }
 const {category,subcategory,search,religion,sort}=req.query;
 const filter={...active};
 if(category)filter.category=String(category);
 if(subcategory)filter.subcategory=String(subcategory);
 if(religion)filter.religions=String(religion);
 if(search){
  const pattern=String(search).trim().slice(0,80).replace(/[\^$.*+?()[\]{}|]/g,'\\$&');
  filter.title={$regex:pattern,$options:'i'};
 }
 const key=JSON.stringify({category,subcategory,search,religion,sort}),item=cache.get(key);
 if(item && Date.now()-item.at<TTL)return res.json(item.data);
 try{
  let query=Listing.find(filter).lean();
  if(sort==='price-asc')query=query.sort({price:1});
  else if(sort==='price-desc')query=query.sort({price:-1});
  else query=query.sort({createdAt:-1});
  const data=(await query.maxTimeMS(12000)).map(withSeoSlug);
  setCached(key,data);
  res.set('Cache-Control','public, max-age=30, stale-while-revalidate=120');
  res.json(data);
 }catch(e){
  console.error('Catalog DB query failure',e);
  if(item && Date.now()-item.at<STALE){
   res.set('Warning','110 - "Catalog temporarily stale"');return res.json(item.data);
  }
  res.set('Retry-After','30').status(503).json({error:'Catalog temporarily unavailable'});
 }
});
router.get('/seo-index',async(_req,res)=>{
 try{await ensureCatalogVersion();}catch(e){return res.status(503).json({error:'Catalog revision check unavailable'});}
 const key='seo-index',item=cache.get(key);
 if(item && Date.now()-item.at<TTL)return res.json(item.data);
 try{
  const data=(await Listing.find({...active,...searchIndexFilter()}).select('_id title slug category subcategory price quantityPricing images description seoTitle seoDescription createdAt updatedAt').lean().maxTimeMS(12000)).map(withSeoSlug);
  setCached(key,data);
  res.set('Cache-Control','public, max-age=60, stale-while-revalidate=300');
  res.json(data);
 }catch(e){
  if(item && Date.now()-item.at<STALE)return res.json(item.data);
  res.set('Retry-After','30').status(503).json({error:'SEO catalog unavailable'});
 }
});
// The unversioned public listing and checkout contracts are untouched.
function requireProductMasterAccess(req,res,next){
 res.set('Cache-Control','private, no-store');
 const authorized=()=>req.user?.role==='admin'||req.user?.permissions?.canManageProducts===true;
 const respond=()=>authorized()?next():res.status(403).json({error:'Not authorized for product management.'});
 // The store app already authenticates listing writes. Authenticate reads here.
 return req.user?respond():verifyToken(req,res,respond);
}
// Dedicated scope: never resend image, price, publication, or slug fields to edit SEO.
router.get('/:id/search-visibility',requireProductMasterAccess,async(req,res)=>{
 const id=req.params.id;
 if(!/^[a-f0-9]{24}$/i.test(id))return res.status(400).json({error:'Invalid product ID.'});
 try{
  const product=await Listing.findById(id).select('_id searchIndexable').lean().maxTimeMS(5000);
  if(!product)return res.status(404).json({error:'Product not found.'});
  return res.json({indexable:listingSearchIndexable(product)});
 }catch{return res.status(503).json({error:'Search settings temporarily unavailable.'});}
});
router.put('/:id/search-visibility',requireProductMasterAccess,async(req,res)=>{
 const id=req.params.id,change=parseSearchVisibilityUpdate(req.body);
 if(!/^[a-f0-9]{24}$/i.test(id)||!change)return res.status(400).json({error:'Invalid search visibility change.'});
 try{
  const product=await Listing.findOneAndUpdate(
   {_id:id,...searchVisibilityExpectation(change.expected)},{$set:{searchIndexable:change.indexable}},
   {returnDocument: 'after',runValidators:true,maxTimeMS:5000}).select('_id searchIndexable').lean();
  if(!product){
   if(!(await Listing.exists({_id:id}).maxTimeMS(5000)))return res.status(404).json({error:'Product not found.'});
   return res.status(409).json({error:'Search settings changed. Reload before saving.'});
  }
  await afterCatalogWrite();
  return res.json({indexable:listingSearchIndexable(product)});
 }catch{return res.status(503).json({error:'Search settings temporarily unavailable.'});}
});
router.get('/:id/master',requireProductMasterAccess,async(req,res)=>{
 const id=req.params.id;
 if(!/^[a-f0-9]{24}$/i.test(id))return res.status(400).json({error:'Invalid product ID.'});
 try {
  const product=await Listing.findById(id).select('+productMaster').lean().maxTimeMS(5000);
  if(!product)return res.status(404).json({error:'Product not found.'});
  return res.json(productMasterView(product));
 } catch {
  return res.status(503).json({error:'Product master temporarily unavailable.'});
 }
});
router.put('/:id/master',requireProductMasterAccess,async(req,res)=>{
 const id=req.params.id;
 if(!/^[a-f0-9]{24}$/i.test(id))return res.status(400).json({error:'Invalid product ID.'});
 try {
  const master=parseProductMaster(req.body);
  const product=await Listing.findOneAndUpdate(masterRevisionFilter(id,master.revision),
   {$set:productMasterUpdate(master)},
   {returnDocument: 'after',runValidators:true,maxTimeMS:5000}).select('+productMaster').lean();
  if(!product){
   if(!(await Listing.exists({_id:id}).maxTimeMS(5000)))return res.status(404).json({error:'Product not found.'});
   return res.status(409).json({error:'Product master changed. Refresh before saving.'});
  }
  return res.json(productMasterView(product));
 } catch(error) {
  if(error instanceof ProductMasterInputError)return res.status(400).json({error:error.message});
  return res.status(503).json({error:'Product master temporarily unavailable.'});
 }
});
// Read only public quote metadata here, separate from the cached legacy detail/checkout.
router.get('/:id/options',async(req,res)=>{
 res.set('Cache-Control','no-store');
 const id=req.params.id;
 if(!/^[a-f0-9]{24}$/i.test(id))return res.status(404).json({error:'Product not found.'});
 try{
  const listing=await Listing.findOne({_id:id,...active,published:{$ne:false},
    'productMaster.showForQuotes':true}).select({active:1,published:1,'productMaster.kind':1,
      'productMaster.showForQuotes':1,'productMaster.variants.code':1,'productMaster.variants.name':1,
      'productMaster.variants.size':1,'productMaster.variants.material':1,'productMaster.variants.active':1})
    .lean().maxTimeMS(4000);
  return res.json({options:publicQuoteOptions(listing)});
 }catch{
  return res.status(503).json({error:'Product options temporarily unavailable.'});
 }
});
router.get('/admin/products',requireProductMasterAccess,async(_req,res)=>{
 try{
  const products=await Listing.find({}).sort({createdAt:-1}).lean().maxTimeMS(12000);
  return res.json(products.map(withSeoSlug));
 }catch{return res.status(503).json({error:'Products temporarily unavailable.'});}
});
router.use('/admin/calendar-links',calendarListingCrosswalk);
router.get('/:key',async(req,res)=>{
 const key=String(req.params.key||'');
 if(key.length>150)return res.status(404).json({error:'Listing not found'});
 const identity=canonicalProductUuid.test(key)?{productUuid:key}:mongoose.isValidObjectId(key)?{_id:key}:{slug:key};
 const cacheKey='item:'+key,item=cache.get(cacheKey);
 if(item && Date.now()-item.at<TTL)return res.json(item.data);
 try{
  const p=await Listing.findOne({...active,...identity}).lean().maxTimeMS(12000);
  if(!p)return res.status(404).json({error:'Listing not found'});
  const categoryId=String(p.category?._id||p.category||'');
  let categoryName='';
  if(mongoose.isValidObjectId(categoryId)){
   try{
    const c=await Category.findById(categoryId).select('name').lean().maxTimeMS(4000);
    categoryName=c?.name||'';
   }catch(e){console.warn('Category name lookup skipped for listing',key,e.message);}
  }else if(categoryId && !/^[a-f0-9]{24}$/i.test(categoryId))categoryName=categoryId;
  const data={...withSeoSlug(p),...(categoryName?{categoryName}:{})};setCached(cacheKey,data);
  res.set('Cache-Control','public, max-age=60, stale-while-revalidate=300');
  res.json(data);
 }catch(e){
  if(item && Date.now()-item.at<STALE)return res.json(item.data);
  res.set('Retry-After','30').status(503).json({error:'Listing temporarily unavailable'});
 }
});
// The existing server-wide canManageProducts guard protects this PUT endpoint.
const replacementUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:4,fields:4,fieldSize:32768,parts:8}}).array('images',4);
function uploadReplacement(file){
 return new Promise((resolve,reject)=>{
  const stream=cloudinary.uploader.upload_stream({folder:'sk-listings',resource_type:'image',allowed_formats:['jpg','jpeg','png','webp']},(err,result)=>err?reject(err):resolve(result));
  stream.end(file.buffer);
 });
}
router.put('/:id/images',(req,res,next)=>replacementUpload(req,res,error=>error?res.status(400).json({error:'Choose up to four JPG, PNG or WebP files, each under 5 MB.'}):next()),async(req,res)=>{
 const uploaded=[];
 try{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Invalid product ID.'});
  const current=await Listing.findById(req.params.id).select('images imageAssetIds').lean();
  if(!current)return res.status(404).json({error:'Product not found.'});
  const files=req.files||[];let plan,attachment;
  let expected;
  try{expected=JSON.parse(req.body.expectedImages||'null');}
  catch{return res.status(400).json({error:'Invalid image list.'});}
  try{
   if(Object.hasOwn(req.body,'assetId')){
    attachment=await planProductLibraryAttachment({current,expected,mode:req.body.mode,slot:req.body.slot,
     assetId:req.body.assetId,fileCount:files.length,assets:assetCollection(),cloudName:process.env.CLOUDINARY_CLOUD_NAME});
   }else{
    try{plan=planImageReplacement({current:current.images||[],expected,mode:req.body.mode,slot:Number(req.body.slot),count:files.length});}
    catch(error){return res.status(error.status||400).json({error:error.message,...(error.status===409?{currentImages:current.images||[]}:{})});}
    if(files.some(f=>!isSupportedImage(f.buffer)))return res.status(400).json({error:'Only JPG, PNG and WebP images are accepted.'});
   }
  }catch(error){
   if(error.status!==400&&error.status!==409) throw error;
   return res.status(error.status).json({error:error.message,...(error.status===409?{currentImages:current.images||[]}:{})});
  }
  for(const file of files){const result=await uploadReplacement(file);uploaded.push(result);if(!result?.secure_url||!result.public_id)throw Error('Incomplete Cloudinary upload response.');}
  for(let i=0;i<uploaded.length;i++)await registerPublicUpload(uploaded[i],{name:files[i].originalname,source:'catalogue-replacement'});
  if(!attachment){
   const images=plan(uploaded.map(r=>r.secure_url));
   attachment={images,imageAssetIds:await registeredImageRefs(images)};
  }
  const product=await Listing.findOneAndUpdate(listingImageCompareAndSet(current),{$set:{...attachment,updatedAt:new Date()}},{returnDocument: 'after',runValidators:true});
  if(!product){
   const latest=await Listing.findById(current._id).select('images').lean().maxTimeMS(3000).catch(()=>null);
   return res.status(409).json({error:'Product images changed. Refresh and try again.',...(latest?{currentImages:latest.images||[]}:{})});
  }
  await afterCatalogWrite();res.json(product);
 }catch(error){console.error('Product image replacement failed:',error?.message);res.status(502).json({error:'Image replacement failed. Existing images were not changed unless the save completed. Check Cloudinary credentials or usage and retry.'});}
 // Retain registered originals on a failed listing write; no automatic destructive cleanup.
});
router.put('/:id',upload.array('images',4),async(req,res)=>{
 try{
  await registerListingFiles(req);
  const data=payload(req);data.imageAssetIds=await registeredImageRefs(data.images);
  const p=await Listing.findByIdAndUpdate(req.params.id,{$set:{...data,updatedAt:new Date()}},{returnDocument: 'after',runValidators:true});
  if(!p)return res.status(404).json({error:'Listing not found'});
  await afterCatalogWrite();res.json(p);
 }catch(e){res.status(500).json({error:e.message});}
});
router.delete('/:id',async(req,res)=>{
 try{await Listing.findByIdAndDelete(req.params.id);await afterCatalogWrite();res.json({success:true});}
 catch(e){res.status(500).json({error:e.message});}
});
export default router;
