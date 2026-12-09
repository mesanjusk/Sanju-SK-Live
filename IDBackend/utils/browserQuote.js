import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {normalizeCustomerStyleOverrides} from './printTemplate.js';

export const quoteCookie='__Host-sk-quote';
export const quoteSessionLifetime=24*60*60;
export const quoteRequestIndex='order_browser_quote_request_unique';
const hex64=/^[a-f0-9]{64}$/;
const tokenId=/^[a-f0-9]{48}$/;
const revision=/^[a-zA-Z0-9_-]{1,100}$/;
const requestId=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const secureEqual=(a,b)=>hex64.test(a??'')&&hex64.test(b??'')&&
  typeof a==='string'&&typeof b==='string'&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const digest=(secret,label,value)=>createHmac('sha256',secret)
  .update('sk-browser-quote:v1:'+label+'\0').update(value).digest('hex');
const nowSeconds=()=>Math.floor(Date.now()/1000);

export function quoteSameOrigin(origin,configuredOrigin){
  if(typeof origin!=='string'||!configuredOrigin)return false;
  try{
    const allowed=new URL(configuredOrigin);
    return allowed.protocol==='https:'&&!allowed.username&&!allowed.password&&origin===allowed.origin;
  }catch{return false;}
}
export function readQuoteCookie(header){
  if(typeof header!=='string')return null;
  const prefix=quoteCookie+'=';
  const values=header.split(';').map(part=>part.trim()).filter(part=>part.startsWith(prefix));
  return values.length===1?values[0].slice(prefix.length):null;
}
export function issueQuoteSession(secret,now=nowSeconds()){
  const id=randomBytes(24).toString('hex'),expires=now+quoteSessionLifetime;
  const value=id+'.'+expires;
  return {cookie:value+'.'+digest(secret,'cookie',value),scope:digest(secret,'scope',value)};
}
export function verifyQuoteSession(cookie,secret,now=nowSeconds()){
  if(typeof cookie!=='string'||cookie.length>128||!secret)return null;
  const parts=cookie.split('.'),[id,exp,signature]=parts;
  if(parts.length!==3||!tokenId.test(id)||!/^\d{9,12}$/.test(exp)||!hex64.test(signature))return null;
  const expires=Number(exp),value=id+'.'+exp;
  if(expires<=now||expires>now+quoteSessionLifetime||!secureEqual(signature,digest(secret,'cookie',value)))return null;
  return {value,scope:digest(secret,'scope',value)};
}
export function prepareBrowserQuote(session,input,secret,quote){
  if(!session||!hex64.test(input?.scope??'')||!secureEqual(input.scope,session.scope)||
     typeof input?.requestId!=='string'||!requestId.test(input.requestId))
    return null;
  const bound=session.value+'\0'+input.requestId;
  return {
    key:digest(secret,'request',bound),
    trackingToken:digest(secret,'tracking',bound),
    fingerprint:digest(secret,'input',JSON.stringify(quote)),
  };
}
export function sanitizeQuotePersonalisation(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.version!=='string'||
     !revision.test(input.version)||!input.values||typeof input.values!=='object'||Array.isArray(input.values))
    throw Error('Review the current personalised design before saving.');
  if(Object.keys(input).some(key=>!['version','values','styles'].includes(key)))
    throw Error('Review the editable fields before saving.');
  const fields=Object.keys(input.values).sort();
  if(fields.length>80||fields.some(id=>!/^f_[a-zA-Z0-9_-]{1,60}$/.test(id)||
    typeof input.values[id]!=='string'||input.values[id].length>300||
    /[\u0000-\u001f\u007f]/.test(input.values[id])))
    throw Error('Review the editable fields before saving.');
  const styles=normalizeCustomerStyleOverrides(input.styles);
  return {version:input.version,values:Object.fromEntries(fields.map(id=>[id,input.values[id]])),
    ...(Object.keys(styles).length?{styles}:{})};
}
export function hasUniqueQuoteRequestIndex(indexes){
  return indexes.some(index=>index?.name===quoteRequestIndex&&index.unique===true&&index.sparse===true&&
    Object.keys(index.key??{}).length===1&&index.key.browserQuoteRequestKey===1&&
    !index.partialFilterExpression);
}
export class BrowserQuoteConflict extends Error {}
export async function saveOrReplayBrowserQuote({attempt,lookup,create}){
  function replay(order){
    if(!secureEqual(order.browserQuoteFingerprint,attempt.fingerprint))
      throw new BrowserQuoteConflict('This request has already been saved with different details. Review your order reference.');
    return {order,created:false};
  }
  const previous=await lookup(attempt.key);
  if(previous)return replay(previous);
  try{return {order:await create(),created:true};}
  catch(error){
    if(error?.code!==11000)throw error;
    const winner=await lookup(attempt.key);
    if(!winner)throw error;
    return replay(winner);
  }
}
