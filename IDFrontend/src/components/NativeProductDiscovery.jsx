import {useEffect,useId,useState} from 'react';
import {Alert,Button,Dialog,DialogActions,DialogContent,DialogTitle} from '@mui/material';
import DesignManifestSummary from './DesignManifestSummary';

const labels={calendar:'Calendar','wedding-pdf':'Wedding PDF',invitation:'E‑Invite'};
const route='/api/sk-unified/catalogue?view=native-products';
const style='mt-1 block w-full rounded-lg border border-violet-200 bg-white p-2 text-sm';
const initialRequest={source:'calendar',q:'',page:1};
export default function NativeProductDiscovery({onClose}){
 const titleId=useId(),summaryId=useId();
 const [result,setResult]=useState(null),[error,setError]=useState(false),[reload,setReload]=useState(0);
 const [request,setRequest]=useState(initialRequest),[query,setQuery]=useState('');
 const {source,q,page}=request;
 useEffect(()=>{
  const controller=new AbortController();
  setResult(null);setError(false);
  const params=new URLSearchParams({source,q,page:String(page)});
  fetch(route+'&'+params,{signal:controller.signal,cache:'no-store'}).then(async response=>{
   if(!response.ok)throw new Error();
   const data=await response.json();
   if(data.version!==1||data.source!==source||data.page!==page||!Array.isArray(data.products))throw new Error();
   if(!controller.signal.aborted)setResult({...data,q});
  }).catch(()=>{if(!controller.signal.aborted)setError(true);});
  return ()=>controller.abort();
 },[source,q,page,reload]);
 const visible=result?.source===source&&result.page===page&&result.q===q?result:null;

 return <Dialog open onClose={onClose} fullWidth maxWidth="md" scroll="paper" aria-labelledby={titleId} aria-describedby={summaryId}>
  <DialogTitle id={titleId}>Calendar, Wedding PDF and E‑Invite products</DialogTitle>
  <DialogContent dividers>
   <p id={summaryId} className="mb-4 text-sm text-gray-700">Browse published products from the three studios. Each entry keeps its existing public link. To change a product, use its studio in the workspace sidebar.</p>
   <form className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={e=>{e.preventDefault();setRequest({...request,q:query.trim(),page:1});}}>
    <label className="text-sm font-medium">Studio
     <select className={style} value={source} onChange={e=>setRequest({source:e.target.value,q:query.trim(),page:1})}>
      {Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
     </select>
    </label>
    <label className="text-sm font-medium">Name or product reference
     <input className={style} type="search" placeholder="Search studio products" maxLength={100} value={query} onChange={e=>setQuery(e.target.value)}/>
    </label>
    <Button type="submit" variant="outlined">Search</Button>
   </form>
   {error?<Alert className="mt-4" severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>Retry</Button>}>Could not load studio products.</Alert>
    : !visible?<p role="status" className="mt-4">Loading studio products…</p>:<>
     {!visible.products.length?<p role="status" className="mt-4 text-sm text-gray-600">{q||page>1?'No matching studio products on this page.':'No published products in this studio yet.'}</p>:
      <ul className="mt-4 space-y-2">
       {visible.products.map(row=><li key={row.reference} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-100 bg-violet-50 p-3">
        <div>
         <p className="font-semibold">{row.title}</p>
         <p className="text-xs text-gray-700">{labels[row.source]} · {row.details}</p>
         <p className="break-all font-mono text-xs text-gray-600">{row.reference}</p>
         {row.manifest&&<details className="mt-2 text-xs">
          <summary className="cursor-pointer font-medium text-violet-900">Design reference</summary>
          <div className="mt-1"><DesignManifestSummary manifest={row.manifest}/></div>
         </details>}
        </div>
        <a aria-label={'Open '+row.title+' on storefront'} href={row.href} target="_blank" rel="noopener noreferrer"
         className="rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm font-medium text-violet-900">Open storefront</a>
       </li>)}
      </ul>
     }
     {(page>1||visible.hasMore)&&<div aria-label="Studio product pages" className="flex flex-wrap items-center gap-2 pt-3">
      <Button disabled={page===1} onClick={()=>setRequest({...request,page:page-1})}>Previous</Button>
      <span role="status" className="text-sm">Page {page}</span>
      <Button disabled={!visible.hasMore} onClick={()=>setRequest({...request,page:page+1})}>Next</Button>
     </div>}
    </>}

  </DialogContent>
  <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
 </Dialog>;
}
