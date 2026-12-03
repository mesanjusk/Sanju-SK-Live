import {months} from './calendar.mjs';
export const formatOf=v=>String(v)==='3'?'3':'6';
export const sideLabels=f=>formatOf(f)==='3'?['JAN–FEB','NOV–DEC','MAR–APR','SEP–OCT','MAY–JUN','JUL–AUG']:months;
export const formatLabel=f=>formatOf(f)+'-page front & back';
export const formatKeys=['table-3','table-6','wall-3','wall-6'];
export const designKey=(type,f)=>type+'-'+formatOf(f);
export const artworkId=(id,slot,type,f='6')=>(formatOf(f)==='3'?'3:':'')+(type==='wall'?'wall:':'')+id+':'+slot;
export const validSlot=(v,f)=>formatOf(f)==='3'?/^[0-5]$/.test(v||''):v==='all'||/^(?:[0-9]|1[01])$/.test(v||'');
export function artworkKeys(id,slot,type,f){return [...new Set([artworkId(id,slot,type,f),...(formatOf(f)==='6'?[artworkId(id,'all',type,f)]:[]),artworkId('default',slot,type,f),...(formatOf(f)==='6'?[artworkId('default','all',type,f)]:[])])]}
export function artworkReady(docs,id,type,format){return sideLabels(format).every((_,i)=>artworkKeys(id,String(i),type,format).some(k=>docs.some(d=>d._id===k&&d.approved===true)))}
export function availableFormats(published={},hidden={}){return ['table','wall'].flatMap(type=>['3','6'].filter(f=>published[designKey(type,f)]!==false&&!hidden[designKey(type,f)]).map(format=>({type,format})))}
export const sampleMonths=(format,slot)=>formatOf(format)==='3'?[[0,1],[10,11],[2,3],[8,9],[4,5],[6,7]][slot]||[0,1]:[slot];


export function parseCentreLink(value) {
 const origins = new Set(['https://www.sanjusk.in', 'https://sanjusk.in', 'https://sk-calendar.onrender.com']);
 try {
  const url = new URL(value);
  if (!origins.has(url.origin) || url.username || url.password) return null;
  return url.pathname.match(/^\/(?:calendar\/)?c\/([a-f0-9]{24}\.\d{1,16}\.[\w-]{43})\/?$/)?.[1] ?? null;
 } catch {
  return null;
 }
}
