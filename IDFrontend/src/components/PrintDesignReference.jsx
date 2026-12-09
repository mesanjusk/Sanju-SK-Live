import {useEffect,useId,useState} from 'react';
import {Alert,Button,Dialog,DialogActions,DialogContent,DialogTitle} from '@mui/material';
import DesignManifestSummary from './DesignManifestSummary';

export default function PrintDesignReference({product,onClose}){
 const id=useId(),infoId=useId(),[result,setResult]=useState(null),[error,setError]=useState(false),[reload,setReload]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  setResult(null);setError(false);
  const params=new URLSearchParams({view:'design-manifest',source:'print',id:product._id});
  fetch('/api/sk-unified/catalogue?'+params,{cache:'no-store',signal:controller.signal}).then(async response=>{
   if(!response.ok)throw new Error();
   const data=await response.json();
   if(data.manifest!==null&&data.manifest?.version!==1)throw new Error();
   if(!controller.signal.aborted)setResult(data);
  }).catch(()=>{if(!controller.signal.aborted)setError(true);});
  return ()=>controller.abort();
 },[product._id,reload]);
 return <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby={id} aria-describedby={infoId}>
  <DialogTitle id={id}>Print design reference</DialogTitle>
  <DialogContent dividers>
   <p id={infoId} className="mb-3 text-sm font-semibold break-words">{product.title}</p>
   {error?<Alert severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>Retry</Button>}>Could not load the design reference.</Alert>
    :!result?<p role="status">Loading design reference…</p>
    :result.manifest?<>
     <DesignManifestSummary manifest={result.manifest}/>
     <a href={result.manifest.href} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-medium underline">Open storefront</a>
    </>:<p role="status" className="text-sm text-gray-700">There is no published, immutable print revision for this product. Existing artwork was not changed.</p>}
  </DialogContent>
  <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
 </Dialog>;
}
