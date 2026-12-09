// Versioned, bounded physical-size template. No arbitrary HTML/SVG, external URLs or unapproved customer styles.
import {createHash,randomUUID} from 'node:crypto';
const bad=()=>{throw Error('Invalid template dimensions, artwork or field settings.')};
const number=(v,min,max)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)bad();return v};
const string=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
const color=v=>{if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))bad();return v};
export const safeAsset=v=>typeof v==='string'&&/^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/[\w./,%~-]+$/.test(v)&&!v.includes('..');
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  [Object.prototype,null].includes(Object.getPrototypeOf(value));
const styleKeys=new Set(['color','bold','italic']);
const policyKeys=new Set(['colors','allowBold','allowItalic']);
const styleError=()=>{throw Error('Choose only the customer text style options offered for this field.')};

function customerStylePolicy(raw){
  if(raw===undefined)return null;
  if(!object(raw)||Object.keys(raw).some(key=>!policyKeys.has(key)))bad();
  const out={};
  if(Object.hasOwn(raw,'colors')){
    if(!Array.isArray(raw.colors)||raw.colors.length>8)bad();
    const colors=raw.colors.map(entry=>color(entry).toLowerCase());
    if(new Set(colors).size!==colors.length)bad();
    if(colors.length)out.colors=colors;
  }
  for(const key of ['allowBold','allowItalic']){
    if(!Object.hasOwn(raw,key))continue;
    if(raw[key]!==true)bad();
    out[key]=true;
  }
  return Object.keys(out).length?out:null;
}

// Canonical syntax is usable in replay fingerprints without requiring a
// current template read. Access decisions still require the saved field policy.
export function normalizeCustomerStyleOverrides(raw){
  if(raw===undefined)return {};
  if(!object(raw)||Object.keys(raw).length>80)styleError();
  const styles={};
  for(const id of Object.keys(raw).sort()){
    const rule=raw[id];
    if(!/^f_[a-zA-Z0-9_-]{1,60}$/.test(id)||!object(rule)||
       Object.keys(rule).some(key=>!styleKeys.has(key)))styleError();
    const out={};
    if(Object.hasOwn(rule,'color')){
      if(typeof rule.color!=='string'||!/^#[a-f0-9]{6}$/i.test(rule.color))styleError();
      out.color=rule.color.toLowerCase();
    }
    for(const key of ['bold','italic']){
      if(!Object.hasOwn(rule,key))continue;
      if(typeof rule[key]!=='boolean')styleError();
      out[key]=rule[key];
    }
    if(!Object.keys(out).length)styleError();
    styles[id]=out;
  }
  return styles;
}

export function normalizeTemplate(raw,images=[]){
 if(!raw||!Array.isArray(raw.pages)||raw.pages.length<1||raw.pages.length>12)bad();
 const width=number(raw.width,10,2500),height=number(raw.height,10,2500);
 const ids=new Set();let count=0;
 const pages=raw.pages.map(page=>{
  if(!page||!Array.isArray(page.fields)||page.fields.length>40)bad();
  const background=page.background||'';
  if(background&&(!safeAsset(background)||!images.includes(background)))bad();
  return {background,color:color(page.color||'#ffffff'),fields:page.fields.map(f=>{
   if(++count>80||!f||typeof f.id!=='string'||!/^f_[a-zA-Z0-9_-]{1,60}$/.test(f.id)||ids.has(f.id))bad();ids.add(f.id);
   const label=string(f.label,80);if(!label)bad();
   const x=number(f.x,0,width),y=number(f.y,0,height),w=number(f.w,1,width),h=number(f.h,1,height),fontSize=number(f.fontSize,1,Math.min(150,height));
   if(x+w>width+.0001||y+h>height+.0001||fontSize>h)bad();
   if(!['left','center','right'].includes(f.align)||!['sans','serif'].includes(f.font))bad();
   const maxLength=number(f.maxLength,1,300);if(!Number.isInteger(maxLength))bad();
   const customerStyle=customerStylePolicy(f.customerStyle);
   return {id:f.id,label,x,y,w,h,fontSize,align:f.align,font:f.font,color:color(f.color),maxLength,defaultValue:string(f.defaultValue,maxLength),required:f.required===true,
     ...(customerStyle?{customerStyle}:{})};
  })};
 });
 if(!count)bad();
 return {version:randomUUID(),schemaVersion:1,width,height,pages,enabled:raw.enabled===true};
}
// Version 1 hashes the canonical template only, never customer-entered text.
export function templateHash(template){
 const canonical=JSON.stringify(template,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)
   ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value);
 return createHash('sha256').update('sk-print-template:v1\n').update(canonical).digest('hex');
}
export function snapshotTemplate(template,input){
 if(!template?.enabled){if(input)throw Error('This template is not published. Refresh the product.');return null;}
 if(!object(input)||input.version!==template.version||!object(input.values))
   throw Error('Please personalise the current design before ordering.');
 if(Object.keys(input).some(key=>!['version','values','styles'].includes(key)))styleError();
 const fields=template.pages.flatMap(p=>p.fields),values={};
 if(Object.keys(input.values).some(k=>!fields.some(f=>f.id===k)))throw Error('Unexpected editable field.');
 for(const f of fields){const value=input.values[f.id]??f.defaultValue;if(typeof value!=='string'||value.length>f.maxLength||/[\u0000-\u001f\u007f]/.test(value)||f.required&&!value.trim())throw Error('Check '+f.label);values[f.id]=value.trim();}
 const styles=normalizeCustomerStyleOverrides(input.styles);
 const byId=new Map(fields.map(field=>[field.id,field]));
 for(const [id,style] of Object.entries(styles)){
   const options=byId.get(id)?.customerStyle;
   if(!options||
      (Object.hasOwn(style,'color')&&(!Array.isArray(options.colors)||!options.colors.includes(style.color)))||
      (Object.hasOwn(style,'bold')&&options.allowBold!==true)||
      (Object.hasOwn(style,'italic')&&options.allowItalic!==true))styleError();
 }
 return {template:structuredClone(template),values,templateSha256:templateHash(template),
   ...(Object.keys(styles).length?{styles}:{})};
}
