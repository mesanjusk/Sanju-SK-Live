import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {Alert,Autocomplete,Button,Dialog,DialogActions,DialogContent,DialogTitle,TextField} from '@mui/material';
import api from '../api';

const endpoint='/api/listings/admin/calendar-links';
const formats={
 'table-3':'Table · 3-page format','table-6':'Table · 6-page format',
 'wall-3':'Wall · 3-page format','wall-6':'Wall · 6-page format',
};
const objectId=/^[a-f0-9]{24}$/;

export default function CalendarCatalogueLinks({products,onClose}){
 const titleId=useId(),descriptionId=useId(),request=useRef(null);
 const [loaded,setLoaded]=useState(null),[draft,setDraft]=useState({}),[reload,setReload]=useState(0);
 const [saving,setSaving]=useState(false),[error,setError]=useState(''),[stale,setStale]=useState(false),[success,setSuccess]=useState('');
 const eligible=useMemo(()=>products.filter(product=>objectId.test(product._id)&&product.active!==false&&product.published!==false)
  .map(product=>({id:product._id,title:product.title??'Untitled product'})),[products]);

 function useSaved(data){
  setLoaded(data);
  setDraft(Object.fromEntries(data.links.map(row=>[row.format,row.listingId])));
 }
 useEffect(()=>{
  const controller=new AbortController();
  setLoaded(null);setError('');setStale(false);setSuccess('');
  api.get(endpoint,{signal:controller.signal,timeout:12000}).then(({data})=>{
   if(!controller.signal.aborted)useSaved(data);
  }).catch(()=>{
   if(!controller.signal.aborted)setError('Could not load Calendar catalogue links.');
  });
  return ()=>controller.abort();
 },[reload]);
 useEffect(()=>()=>request.current?.abort(),[]);

 const dirty=loaded&&Object.keys(formats).some(key=>(draft[key]??null)!==(loaded.links.find(link=>link.format===key)?.listingId??null));
 function close(){
  if(!saving&&(!dirty||window.confirm('Discard unsaved Calendar link changes?')))onClose();
 }
 async function save(event){
  event.preventDefault();
  if(!dirty||request.current||stale)return;
  const controller=new AbortController();
  request.current=controller;setSaving(true);setError('');setSuccess('');
  try{
   const links=Object.keys(formats).filter(format=>draft[format]).map(format=>({format,listingId:draft[format]}));
   const {data}=await api.put(endpoint,{version:loaded.version,links},{signal:controller.signal,timeout:15000});
   if(!controller.signal.aborted){useSaved(data);setSuccess('Calendar catalogue links saved. Orders and prices are unchanged.');}
  }catch(e){
   if(!controller.signal.aborted){
    const status=e.response?.status;
    setStale(status===409||!status||status>=500);
    setError(e.response?.data?.error||'The update could not be confirmed. Reload to see the current links.');
   }
  }finally{
   request.current=null;
   if(!controller.signal.aborted)setSaving(false);
  }
 }
 return <Dialog open onClose={close} fullWidth maxWidth="sm" aria-labelledby={titleId} aria-describedby={descriptionId}>
  <DialogTitle id={titleId}>Calendar product links</DialogTitle>
  <DialogContent dividers>
   <p id={descriptionId} className="mb-4 text-sm text-gray-700">Link a published storefront product to a Calendar format only when you have verified that they represent the same item. Leave unverified formats unlinked. This records catalogue identity only; it does not change Calendar pages, pricing or where orders are stored.</p>
   {!loaded&&!error&&<p role="status" className="text-sm">Loading Calendar links…</p>}
   {error&&<Alert className="mb-3" severity="error" action={stale||!loaded?<Button onClick={()=>setReload(n=>n+1)}>{stale?'Discard edits and reload':'Retry'}</Button>:undefined}>{error}</Alert>}
   {success&&<Alert className="mb-3" severity="success" role="status">{success}</Alert>}
   {loaded&&<form id={titleId+'-form'} onSubmit={save} className="space-y-3">
    {Object.entries(formats).map(([key,label])=>{
     const selectedId=draft[key];
     const saved=loaded.links.find(link=>link.format===key);
     const usedElsewhere=new Set(Object.keys(formats).filter(format=>format!==key).map(format=>draft[format]).filter(Boolean));
     const available=eligible.filter(product=>!usedElsewhere.has(product.id));
     const selected=selectedId?available.find(item=>item.id===selectedId)??(saved?.listingId===selectedId?(saved.listing??{id:selectedId,title:'Unavailable storefront product'}):null):null;
     const unavailable=Boolean(selectedId&&saved?.listingId===selectedId&&!saved.listing);
     const choices=selected&&!available.some(option=>option.id===selected.id)?[selected,...available]:available;
     return <Autocomplete key={key} options={choices} value={selected} disabled={saving||stale}
      isOptionEqualToValue={(option,value)=>option.id===value.id}
      getOptionLabel={option=>option.title+' ('+option.id+')'} onChange={(_,option)=>{setDraft(current=>({...current,[key]:option?.id??null}));setSuccess('');}}
      renderInput={params=><TextField {...params} label={label} placeholder="Not linked" size="small"
       helperText={unavailable?'Existing link is unavailable or unpublished. Remove or replace it before saving.':' '}/>}/>;
    })}
   </form>}
  </DialogContent>
  <DialogActions>
   <Button onClick={close} disabled={saving}>Close</Button>
   <Button type="submit" form={titleId+'-form'} variant="contained" disabled={!dirty||saving||stale}>{saving?'Saving…':'Save Calendar links'}</Button>
  </DialogActions>
 </Dialog>;
}
