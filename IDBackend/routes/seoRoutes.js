import express from 'express';
import Listing from '../models/Listing.js';
import Category from '../models/Category.js';
import {readCatalogCacheRevision} from '../utils/catalogCacheRevision.js';
import {searchIndexFilter,slugify,withSeoSlug} from '../utils/productSeo.js';
import {misSitemapPaths} from '../utils/misProductSeo.mjs';
import {SERVICE_PAGES,isIndexable} from '../platform/storefront/servicePages.js';
import {countMatching} from '../platform/storefront/view.js';
const SITE='https://www.sanjusk.in';
// Only addresses that open a real page. Service pages about a kind of card
// join once enough cards match (platform/storefront/servicePages.js).
const staticPages=['/','/catalogue','/wedding-packages','/calendar','/contact','/order-information'];
const guideSlugs=['visiting-cards','birthday','mementos','cutouts','name-plates','envelopes','id-cards'];
// Design galleries are listed only while they have designs to show.
const galleries=[['/invitations','WEBSITE'],['/wedding-pdfs','PDF']];
let snapshot,loadedAt=0,observedRevision=null;
async function data(){
 const revision=await readCatalogCacheRevision();
 if(observedRevision!==revision){observedRevision=revision;snapshot=null;loadedAt=0;}
 if(snapshot && Date.now()-loadedAt<120000)return snapshot;
 try{
  const [products,categories,types]=await Promise.all([
   Listing.find({active:{$ne:false},published:{$ne:false},...searchIndexFilter()}).select('_id title slug category images description seoDescription price quantityPricing createdAt updatedAt').lean().maxTimeMS(15000),
   Category.find().select('_id name').lean().maxTimeMS(15000),
   Listing.db.collection('einvite_themes').distinct('type',{isPublished:true}).catch(()=>[])
  ]);
  snapshot={products:products.map(withSeoSlug),categories,designTypes:types};loadedAt=Date.now();return snapshot;
 }catch(e){if(snapshot && Date.now()-loadedAt<86400000)return snapshot;throw e;}
}
const esc=x=>String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function entry(path,date,frequency,priority){
 const stamp=date&&!Number.isNaN(new Date(date).getTime())?'<lastmod>'+new Date(date).toISOString().slice(0,10)+'</lastmod>':'';
 return '<url><loc>'+esc(SITE+path)+'</loc>'+stamp+'<changefreq>'+frequency+'</changefreq><priority>'+priority+'</priority></url>';
}
/** Every catalogue address worth listing, from the same view customers see. */
export function storefrontEntries({view,settings}){
 const count=filter=>countMatching(view,filter);
 return {
  pages:[...SERVICE_PAGES.filter(p=>isIndexable(p,count)).map(p=>'/'+p.slug),
   ...settings.locations.filter(l=>l.active).map(l=>'/areas/'+l.slug)],
  categories:view.categories.map(c=>'/shop/'+c.slug),
  // For the image sitemap.
  products:view.listed.filter(i=>i.seo.indexable&&(i.quality.hasPhoto||i.price!=null)),
 };
}
const xml=(body,extra='')=>'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'+extra+'>\n'+body.join('\n')+'\n</urlset>\n';
export function createSeoRouter({misCatalog, loadSeo = data} = {}) {
const router = express.Router();
router.get('/api/seo/index',async(_req,res)=>{
 try{res.set('Cache-Control','public, max-age=60, stale-while-revalidate=300').json(await loadSeo());}
 catch(e){console.error('SEO index failed',e);res.set('Retry-After','30').status(503).json({error:'SEO index unavailable'});}
});
router.get(['/sitemap.xml','/sitemap-products.xml','/sitemap-images.xml'],async(req,res)=>{
 try{
  const [{products,categories,designTypes=[]}, catalogue] = await Promise.all([loadSeo(), misCatalog?.()]);
  const store=catalogue?.storefront?storefrontEntries(catalogue.storefront):null;
  let body;
  if(req.path==='/sitemap-images.xml'){
   body=(store?.products||[]).filter(i=>i.images.length).map(i=>'<url><loc>'+esc(SITE+i.pageUrl)+'</loc>'+i.images.slice(0,10).map(x=>'<image:image><image:loc>'+esc(x.url)+'</image:loc></image:image>').join('')+'</url>');
  }else{
   body=products.map(p=>entry('/products/'+encodeURIComponent(p.slug),p.updatedAt||p.createdAt,'weekly','0.6'));
   if(catalogue)body.push(...misSitemapPaths(catalogue.products).map(path => entry(path,null,'weekly','0.6')));
   if(req.path==='/sitemap.xml')body.unshift(
    ...[...staticPages,...galleries.filter(([,type])=>designTypes.includes(type)).map(([p])=>p)].map(p=>entry(p,null,p==='/'?'weekly':'monthly',p==='/'?'1.0':'0.7')),
    ...(store?[...store.categories.map(p=>entry(p,null,'weekly','0.9')),...store.pages.map(p=>entry(p,null,'monthly','0.8'))]:[]),
    ...(products.length?[entry('/products',null,'weekly','0.6')]:[]),
    ...[...new Set([...guideSlugs,...categories.map(c=>slugify(c.name))])].map(slug=>entry('/categories/'+encodeURIComponent(slug),null,'weekly','0.6')),
   );
  }
  res.set('Content-Type','application/xml; charset=utf-8');
  res.set('Cache-Control','public, max-age=120, stale-while-revalidate=900');
  res.set('X-Content-Type-Options','nosniff');
  const text=xml(body,req.path==='/sitemap-images.xml'?' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"':'');
  res.status(200).send(req.method==='HEAD'?'':text);
 }catch(e){console.error('Sitemap failed',e?.name || 'Error');res.set('Retry-After','30').status(503).send('Sitemap temporarily unavailable');}
});
router.get('/robots.txt',(_req,res)=>{
 res.type('text/plain').send('User-agent: *\nAllow: /products/\nAllow: /categories/\nAllow: /feeds/google-merchant.xml\nDisallow: /admin\nDisallow: /login\nDisallow: /api/\nDisallow: /upload\nSitemap: '+SITE+'/sitemap.xml\n');
});
return router;
}
