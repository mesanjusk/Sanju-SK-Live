// Optional first-party analytics, without React so the server-rendered shop
// pages and the older app share one implementation.
import {readConsentChoice,saveConsentChoice,forgetConsentChoice,allowConsentPromptAgain} from './consentPreference.mjs';
import {request} from '../storefront/client/http.js';

const forget=visitorId=>request('DELETE','/api/analytics/visitor',{visitorId});
const VISITOR_KEY='sk_analytics_visitor_v2';
const SESSION_KEY='sk_analytics_session_v2';
const ATTR_KEY='sk_analytics_attr_v2';
const ALLOWED_EVENTS=new Set(['pageview','category_view','product_view','product_click',
  'search','favorite_save','checkout_start','quote_request','whatsapp_click','payment_client_confirmed',
  'search_empty','filter_use','product_share','sample_request','estimate_view','personalise_start','personalise_done','cart_add','enquiry_submit']);
// Pages that show one customer's own details are never measured.
const PRIVATE_PAGE=/^\/(admin|login|profile|upload|listing|order-status|shared-shortlist|track-order|quotation)/i;
const clean=s=>String(s||'').toLowerCase().replace(/[^\p{L}\p{M}\p{N} _.-]+/gu,' ').trim().slice(0,64);
function safeCampaign(s){
  const original=String(s||'');
  if(/[0-9]{8,}|@/.test(original))return '';
  return clean(original);
}
function uuid(){
  if(crypto.randomUUID)return crypto.randomUUID();
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const h=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
export function analyticsConsent(){
  return readConsentChoice();
}
export function setAnalyticsConsent(value){
  if(!['accepted','declined'].includes(value))return;
  if(value==='declined'){
    try{
      const prior=localStorage.getItem(VISITOR_KEY);
      localStorage.removeItem(VISITOR_KEY);
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(ATTR_KEY);
      // Opt-out is stored only as a functional preference, not as consent.
      if(prior)forget(prior);
    }catch{}
  }
  saveConsentChoice(value);
  if(typeof window!=='undefined')
    window.dispatchEvent(new CustomEvent('sk-analytics-consent',{detail:value}));
}
export function resetAnalyticsConsent(){
  try{
    const id=localStorage.getItem(VISITOR_KEY);
    localStorage.removeItem(VISITOR_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(ATTR_KEY);
    if(id)forget(id);
  }catch{}
  forgetConsentChoice();
  allowConsentPromptAgain();
  if(typeof window!=='undefined')
    window.dispatchEvent(new CustomEvent('sk-analytics-consent',{detail:'unset'}));
}
function getIds(){
  let visitorId=localStorage.getItem(VISITOR_KEY),isNew=false;
  if(!visitorId){visitorId=uuid();localStorage.setItem(VISITOR_KEY,visitorId);isNew=true;}
  let sessionId=sessionStorage.getItem(SESSION_KEY);
  if(!sessionId){sessionId=uuid();sessionStorage.setItem(SESSION_KEY,sessionId);}
  return {visitorId,sessionId,isNew};
}
function deviceInfo(){
  const ua=navigator.userAgent||'';
  const device=/ipad|tablet/i.test(ua)?'tablet':/mobi|android|iphone/i.test(ua)?'mobile':'desktop';
  const os=/android/i.test(ua)?'Android':/iphone|ipad|ipod/i.test(ua)?'iOS':
    /windows/i.test(ua)?'Windows':/mac os/i.test(ua)?'macOS':
    /linux/i.test(ua)?'Linux':'Other';
  const browser=/edg\//i.test(ua)?'Edge':/firefox|fxios/i.test(ua)?'Firefox':
    /crios|chrome/i.test(ua)?'Chrome':/safari/i.test(ua)?'Safari':'Other';
  const net=navigator.connection?.effectiveType||'unknown';
  const networkType=['slow-2g','2g','3g','4g'].includes(net)?net:'unknown';
  return {device,browser,os,networkType};
}
function attribution(store){
  const params=new URLSearchParams(window.location.search);
  let saved={};
  try{saved=JSON.parse(sessionStorage.getItem(ATTR_KEY)||'{}');}catch{}
  if(!saved.source){
    let host='';
    try{host=new URL(document.referrer).hostname.toLowerCase().slice(0,120);}catch{}
    const isSearch=/\b(google|bing|duckduckgo|yahoo)\b/.test(host);
    const provider=['google','bing','duckduckgo','yahoo','instagram','facebook','pinterest','youtube','whatsapp','twitter'].find(name=>host.includes(name))||'';
    const isSocial=/\b(instagram|facebook|pinterest|youtube|twitter|t\.co|whatsapp)\b/.test(host);
    saved={
      source:safeCampaign(params.get('utm_source')||provider||(host?'referral':'direct')),
      medium:safeCampaign(params.get('utm_medium')||(isSearch?'organic':isSocial?'social':host?'referral':'none')),
      campaign:safeCampaign(params.get('utm_campaign')),
      keyword:safeCampaign(params.get('utm_term')||params.get('q')||params.get('search')),
      referrerDomain:host,
      landingPath:window.location.pathname.slice(0,130)
    };
    if(store)try{sessionStorage.setItem(ATTR_KEY,JSON.stringify(saved));}catch{}
  }
  return saved;
}
/** Campaign details for an enquiry the customer sends themselves. Nothing is stored for this. */
export function enquirySource(){
  if(typeof window==='undefined')return {};
  const {source,medium,campaign,landingPath}=attribution(analyticsConsent()==='accepted');
  return {source,medium,campaign,landing:landingPath};
}
let last={key:'',at:0};
/** Counted once per action: the same event for the same product within two seconds is a double tap. */
export function trackAnalyticsEvent(event,{productId='',categoryId='',categoryName='',keyword='',value=0}={}){
  if(typeof window==='undefined'||!ALLOWED_EVENTS.has(event)||analyticsConsent()!=='accepted')return;
  if(PRIVATE_PAGE.test(window.location.pathname))return;
  const key=[event,productId,categoryId,keyword,window.location.pathname].join('|'),now=Date.now();
  if(last.key===key&&now-last.at<2000)return;
  last={key,at:now};
  try{
    const ids=getIds();
    const path=window.location.pathname.slice(0,160);
    const data={...ids,...deviceInfo(),...attribution(true),path,event,
      productId:String(productId||'').slice(0,50),
      categoryId:String(categoryId||'').slice(0,80),
      categoryName:String(categoryName||'').slice(0,70)};
    if(event==='search'||event==='search_empty')data.keyword=safeCampaign(keyword);
    request('POST','/api/analytics/track',data);
    toTags(event,{productId:data.productId,categoryName:data.categoryName,value});
  }catch{}
}
export function trackWhatsAppClick(productId=''){
  trackAnalyticsEvent('whatsapp_click',{productId});
}

// ---- Google Analytics, Google Ads and Meta Pixel ------------------------------
// Loaded only when an ID is set in Admin and the visitor allowed analytics.
// They are sent the page address without its query, and product IDs. Never a
// name, number, message, wedding date or search words.
const GOOGLE={product_view:'view_item',category_view:'view_item_list',cart_add:'add_to_cart',favorite_save:'add_to_wishlist',checkout_start:'begin_checkout',enquiry_submit:'generate_lead',quote_request:'generate_lead',whatsapp_click:'contact',product_share:'share',sample_request:'sample_request',search:'search_used'};
const META={product_view:'ViewContent',cart_add:'AddToCart',favorite_save:'AddToWishlist',checkout_start:'InitiateCheckout',enquiry_submit:'Lead',quote_request:'Lead',whatsapp_click:'Contact'};
let tags=null,loaded=false;
const loadScript=src=>{const s=document.createElement('script');s.async=true;s.src=src;document.head.appendChild(s);};
const cleanAddress=()=>window.location.origin+window.location.pathname;
export function configureTags(config){tags=config||null;startTags();}
function startTags(){
  if(loaded||!tags||typeof window==='undefined'||analyticsConsent()!=='accepted'||PRIVATE_PAGE.test(window.location.pathname))return;
  const google=tags.ga4||tags.googleAds;
  if(!google&&!tags.metaPixel)return;
  loaded=true;
  if(google){
    window.dataLayer=window.dataLayer||[];
    window.gtag=function(){window.dataLayer.push(arguments);};
    window.gtag('js',new Date());
    for(const id of [tags.ga4,tags.googleAds].filter(Boolean))window.gtag('config',id,{send_page_view:false,page_location:cleanAddress(),page_referrer:'',allow_google_signals:false});
    loadScript('https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(google));
    window.gtag('event','page_view',{page_location:cleanAddress(),page_title:document.title});
  }
  if(tags.metaPixel){
    const f=window.fbq=function(){f.callMethod?f.callMethod.apply(f,arguments):f.queue.push(arguments);};
    window._fbq=f;f.push=f;f.loaded=true;f.version='2.0';f.queue=[];
    // Automatic form reading is off, so contact details typed here stay here.
    f('set','autoConfig',false,tags.metaPixel);f('init',tags.metaPixel);f('track','PageView');
    loadScript('https://connect.facebook.net/en_US/fbevents.js');
  }
}
function toTags(event,{productId,categoryName,value}){
  if(event==='pageview'){startTags();return;}
  if(!loaded)return;
  const money=value>0?{currency:'INR',value:value/100}:{};
  if(window.gtag&&GOOGLE[event])window.gtag('event',GOOGLE[event],{page_location:cleanAddress(),...money,...(productId?{items:[{item_id:productId}]}:{}),...(categoryName?{item_list_name:categoryName}:{})});
  if(window.gtag&&tags.googleAds&&tags.googleAdsLabel&&event==='enquiry_submit')window.gtag('event','conversion',{send_to:tags.googleAds+'/'+tags.googleAdsLabel,...money});
  if(window.fbq&&META[event])window.fbq('track',META[event],{...money,...(productId?{content_ids:[productId],content_type:'product'}:{})});
}
