import {useEffect,useId,useRef,useState} from 'react';
import {Alert,Button,Dialog,DialogActions,DialogContent,DialogTitle} from '@mui/material';
import api from '../api';

export default function ProductSearchVisibility({product,onClose,onUpdated}){
 const titleId=useId(),descriptionId=useId();
 const [indexable,setIndexable]=useState(null),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
 const [error,setError]=useState(''),[needsReload,setNeedsReload]=useState(false);
 const write=useRef(null),url='/api/listings/'+encodeURIComponent(product._id)+'/search-visibility';
 useEffect(()=>{
  const controller=new AbortController();
  setError('');setIndexable(null);setNeedsReload(false);
  api.get(url,{signal:controller.signal,timeout:10000}).then(({data})=>{
   if(typeof data.indexable!=='boolean')throw new Error();
   if(!controller.signal.aborted)setIndexable(data.indexable);
  }).catch(()=>{if(!controller.signal.aborted){setError('Could not load search settings.');setNeedsReload(true);}});
  return ()=>controller.abort();
 },[url,reload]);
 useEffect(()=>()=>write.current?.abort(),[]);

 async function save(){
  if(indexable===null||needsReload||write.current)return;
  const controller=new AbortController();
  write.current=controller;setBusy(true);setError('');
  try{
   const {data}=await api.put(url,{expected:indexable,indexable:!indexable},{signal:controller.signal,timeout:15000});
   if(data.indexable!==!indexable)throw new Error();
   if(!controller.signal.aborted)onUpdated(data.indexable);
  }catch(e){
   if(!controller.signal.aborted){
    const conflict=e.response?.status===409;
    setError(conflict?'Another editor changed these settings. Reload before making a change.':
     'The update could not be confirmed. Reload to check the current setting.');
    setNeedsReload(true);
   }
  }finally{
   write.current=null;
   if(!controller.signal.aborted)setBusy(false);
  }
 }
 const close=()=>{if(!busy)onClose();};
 return <Dialog open onClose={close} fullWidth maxWidth="sm" aria-labelledby={titleId} aria-describedby={descriptionId}>
  <DialogTitle id={titleId}>Search engine visibility</DialogTitle>
  <DialogContent dividers>
   <p className="mb-2 font-semibold break-words">{product.title}</p>
   <p id={descriptionId} className="mb-3 text-sm text-gray-700">Excluding a product requests no indexing and removes it from this site’s product sitemaps. The storefront, direct links, checkout and Google Merchant feed are unchanged. Search engines may take time to reflect the change.</p>
   {error&&<Alert severity="error" action={needsReload?<Button onClick={()=>setReload(n=>n+1)}>Reload</Button>:undefined}>{error}</Alert>}
   {indexable===null&&!error&&<p role="status" className="text-sm">Loading search settings…</p>}
   {indexable!==null&&!needsReload&&<p className="text-sm font-semibold">{indexable?'Indexing allowed (if the product is eligible)':'Excluded from search indexing'}</p>}
  </DialogContent>
  <DialogActions>
   <Button onClick={close} disabled={busy}>Cancel</Button>
   <Button variant="contained" onClick={save} disabled={busy||indexable===null||needsReload}>
    {busy?'Saving…':indexable===true?'Exclude from indexing':'Allow indexing'}
   </Button>
  </DialogActions>
 </Dialog>;
}
