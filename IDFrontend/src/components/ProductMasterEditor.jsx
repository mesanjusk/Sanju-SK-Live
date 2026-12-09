import {useEffect,useId,useRef,useState} from 'react';
import {Alert,Button,Dialog,DialogActions,DialogContent,DialogTitle} from '@mui/material';
import api from '../api';
import {fromPaise,masterDraftPayload} from './productMasterEditor.mjs';

const inputClass='mt-1 block w-full rounded-lg border border-violet-200 bg-white p-2 font-normal text-gray-950 focus:border-violet-500';
const labelClass='block text-sm font-medium text-gray-700';
const emptyVariant={code:'',name:'',size:'',material:'',customization:'',active:true,pricing:[]};
const controllerResponse=e=>e.response?.data?.error||e.response?.data?.message;

function Field({label,data,patch,name,maxLength,inputMode,placeholder}){
 return <label className={labelClass}>{label}<input className={inputClass} value={data[name]} maxLength={maxLength}
  inputMode={inputMode} placeholder={placeholder} onChange={e=>patch(name,e.target.value)}/></label>;
}

export default function ProductMasterEditor({product,onClose}){
 const heading=useId(),summary=useId(),formId=useId();
 const serial=useRef(0),write=useRef(null);
 const [draft,setDraft]=useState(null),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 const [reload,setReload]=useState(0),[conflict,setConflict]=useState(false),[dirty,setDirty]=useState(false);
 const [error,setError]=useState(''),[status,setStatus]=useState('');
 const url='/api/listings/'+encodeURIComponent(product._id)+'/master';
 const keyed=row=>({...row,key:++serial.current});
 const toDraft=data=>({
  revision:data.revision, kind:data.kind, showForQuotes:data.showForQuotes===true,
  variants:data.variants.map(row=>keyed({...row,pricing:row.pricing.map(tier=>keyed({
    minQty:String(tier.minQty), maxQty:tier.maxQty===null?'':String(tier.maxQty), rupees:fromPaise(tier.unitPricePaise)
  }))})),
 });

 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);setError('');setStatus('');setConflict(false);
  api.get(url,{signal:controller.signal,timeout:12000}).then(({data})=>{
   if(!controller.signal.aborted){setDraft(toDraft(data));setDirty(false);}
  }).catch(e=>{
   if(!controller.signal.aborted){setDraft(null);setError(controllerResponse(e)||'Could not load product variants.');}
  }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[url,reload]);
 useEffect(()=>()=>write.current?.abort(),[]);

 const patch=mapping=>{setDraft(current=>mapping(current));setDirty(true);setError('');setStatus('');};
 const setVariants=change=>patch(current=>({...current,variants:change(current.variants)}));
 const setRow=(key,change)=>setVariants(rows=>rows.map(row=>row.key===key?change(row):row));
 const setTier=(rowKey,tierKey,name,value)=>setRow(rowKey,row=>({
  ...row,pricing:row.pricing.map(tier=>tier.key===tierKey?{...tier,[name]:value}:tier)
 }));
 function close(){
  if(!saving&&(!dirty||window.confirm('Discard unsaved variant changes?')))onClose();
 }
 async function save(event){
  event.preventDefault();
  if(!draft||write.current||conflict||!dirty)return;
  let payload;
  try{payload=masterDraftPayload(draft);}catch(e){setError(e.message);return;}
  const controller=new AbortController();write.current=controller;
  setSaving(true);setError('');setStatus('');
  try{
   const {data}=await api.put(url,payload,{signal:controller.signal,timeout:12000});
   if(!controller.signal.aborted){setDraft(toDraft(data));setDirty(false);setStatus('Variant configuration saved. Checkout pricing is unchanged.');}
  }catch(e){
   if(!controller.signal.aborted){
    if(e.response?.status===409)setConflict(true);
    setError(controllerResponse(e)||'The save could not be confirmed. Retry, or close and reopen to check the saved revision.');
   }
  }finally{
   write.current=null;
   if(!controller.signal.aborted)setSaving(false);
  }
 }
 const loadCurrent=()=>setReload(n=>n+1);

 return <Dialog open onClose={close} fullWidth maxWidth="md" aria-labelledby={heading} aria-describedby={summary} scroll="paper">
  <DialogTitle id={heading}>Manage product variants</DialogTitle>
  <DialogContent dividers>
   <p className="font-semibold break-words">{product.title}</p>
   <p id={summary} className="mb-4 mt-2 text-sm text-gray-700">Variants are private unless you enable WhatsApp quote options. Variant prices and customization notes stay private. Standard checkout, the product link and published status stay unchanged.</p>
   {loading&&<p role="status">Loading variants…</p>}
   {error&&<Alert className="my-3" severity="error">{error}</Alert>}
   {status&&<Alert className="my-3" role="status" severity="success">{status}</Alert>}
   {!loading&&(!draft||conflict)&&<Button onClick={loadCurrent} disabled={saving}>
    {conflict?'Discard edits and reload latest version':'Retry loading variants'}
   </Button>}
   {draft&&!loading&&<form id={formId} onSubmit={save}>
    <fieldset disabled={saving||conflict} className="space-y-4">
     <label className={labelClass}>Product type
      <select value={draft.kind} onChange={e=>{const kind=e.target.value;patch(current=>({...current,kind,showForQuotes:kind==='digital'?false:current.showForQuotes}));}} className={'max-w-xs '+inputClass}>
       <option value="physical">Physical</option><option value="digital">Digital</option><option value="hybrid">Physical and digital</option>
      </select>
     </label>
     <label className="flex items-start gap-2 rounded-lg border border-violet-100 bg-violet-50 p-3 text-sm">
      <input className="mt-1" type="checkbox" checked={draft.showForQuotes} disabled={draft.kind==='digital'}
       onChange={e=>{const showForQuotes=e.target.checked;patch(current=>({...current,showForQuotes}));}}/>
      <span><strong>Show active options for WhatsApp quotes</strong><br/>
       Customers can see each active option’s code, name, size and material for a published physical product. This does not make variants available at checkout.</span>
     </label>
     <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Variants ({draft.variants.length}/32)</h3>
      <button type="button" disabled={draft.variants.length>=32} className="rounded-lg border border-violet-300 px-3 py-2 text-sm text-violet-900 disabled:opacity-50"
       onClick={()=>{const row=keyed(emptyVariant);setVariants(rows=>[...rows,row]);}}>Add variant</button>
     </div>
     {!draft.variants.length&&<p className="text-sm text-gray-600">No variants configured. Add one for each size, material or other option you want to track.</p>}
     {draft.variants.map((row,index)=>{
      const change=(name,value)=>setRow(row.key,current=>({...current,[name]:value}));
      return <fieldset className="rounded-xl border border-violet-200 bg-violet-50 p-3" key={row.key}>
       <legend className="px-1 font-semibold">Variant {index+1}{row.code?' · '+row.code:''}</legend>
       <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Code" name="code" maxLength={40} data={row} patch={change} placeholder="IVORY-A5"/>
        <Field label="Name" name="name" maxLength={100} data={row} patch={change}/>
        <Field label="Size" name="size" maxLength={80} data={row} patch={change}/>
        <Field label="Material" name="material" maxLength={100} data={row} patch={change}/>
        <Field label="Customization notes" name="customization" maxLength={500} data={row} patch={change}/>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={row.active} onChange={e=>change('active',e.target.checked)}/> Active in configuration</label>
       </div>
       <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Quantity price slabs ({row.pricing.length}/24)</h4>
        <button type="button" className="rounded-md border border-violet-300 bg-white px-2 py-1 text-sm disabled:opacity-50"
         disabled={row.pricing.length>=24} onClick={()=>{const tier=keyed({minQty:'',maxQty:'',rupees:''});setRow(row.key,current=>({...current,pricing:[...current.pricing,tier]}));}}>Add price slab</button>
       </div>
       <p className="mb-2 text-xs text-gray-600">Enter the price per unit. A blank maximum means no upper limit.</p>
       {row.pricing.map((tier,tierIndex)=><fieldset key={tier.key} className="mb-2 grid grid-cols-1 gap-2 rounded-lg border border-violet-200 p-2 min-[420px]:grid-cols-2 sm:grid-cols-4">
        <legend className="px-1 text-xs">Slab {tierIndex+1}</legend>
        <Field label="Min quantity" name="minQty" inputMode="numeric" maxLength={6} data={tier} patch={(name,value)=>setTier(row.key,tier.key,name,value)}/>
        <Field label="Max quantity" name="maxQty" inputMode="numeric" maxLength={6} data={tier} patch={(name,value)=>setTier(row.key,tier.key,name,value)}/>
        <Field label="Unit price (₹)" name="rupees" inputMode="decimal" maxLength={10} data={tier} patch={(name,value)=>setTier(row.key,tier.key,name,value)}/>
        <button type="button" className="self-end rounded-lg px-2 py-2 text-left text-sm text-red-700"
         aria-label={'Remove slab '+(tierIndex+1)+' from variant '+(index+1)} onClick={()=>setRow(row.key,current=>({...current,pricing:current.pricing.filter(item=>item.key!==tier.key)}))}>Remove slab</button>
       </fieldset>)}
       <button type="button" aria-label={'Remove variant '+(index+1)} className="mt-2 rounded-lg px-2 py-1 text-sm text-red-700" onClick={()=>setVariants(rows=>rows.filter(item=>item.key!==row.key))}>Remove variant</button>
      </fieldset>;
     })}
    </fieldset>
   </form>}
  </DialogContent>
  <DialogActions>
   <Button onClick={close} disabled={saving}>Close</Button>
   <Button type="submit" form={formId} variant="contained" disabled={!draft||!dirty||loading||saving||conflict}>{saving?'Saving…':'Save variants'}</Button>
  </DialogActions>
 </Dialog>;
}
