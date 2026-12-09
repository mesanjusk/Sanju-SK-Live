import {useState,useEffect,useRef} from 'react';
import api from '../api';
import toast from 'react-hot-toast';
import MediaLibraryPicker from './MediaLibraryPicker';
import {safeMediaUrls} from './admin/mediaWorkspace.mjs';
import {clearCatalogCache} from './mobile/catalogSessionCache.mjs';
const accepted=['image/jpeg','image/png','image/webp'];
function LocalPreview({file}){
 const [src,setSrc]=useState('');
 useEffect(()=>{const url=URL.createObjectURL(file);setSrc(url);return()=>URL.revokeObjectURL(url)},[file]);
 return <img src={src||undefined} alt={file.name} className="h-24 w-24 object-contain rounded-lg border"/>;
}
export default function ReplaceProductImages({product,onClose,onSaved}){
 const [existing,setExisting]=useState(()=>Array.isArray(product.images)?product.images:[]);
 const [asset,setAsset]=useState(null),[stale,setStale]=useState(false);
 const [mode,setMode]=useState('all'),[slot,setSlot]=useState(0),[files,setFiles]=useState([]),[busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[error,setError]=useState('');
 const input=useRef(null);
 function changeMode(value){setMode(value);setFiles([]);setAsset(null);setError('');if(input.current)input.current.value='';}
 function choose(e){const list=Array.from(e.target.files||[]);setError('');setAsset(null);if(!list.length){setFiles([]);return}if(list.length>(mode==='all'?4:1)||list.some(f=>!accepted.includes(f.type)||f.size>5*1024*1024||!f.size)){setFiles([]);setError('Choose valid JPG, PNG or WebP files, each under 5 MB. Maximum '+(mode==='all'?4:1)+'.');e.target.value='';return}setFiles(list)}
 function reuse(item){if(!item||!(/^[a-f0-9]{64}$/).test(item._id))return;
  setAsset(item);setFiles([]);setError('');if(input.current)input.current.value='';
 }
 async function save(e){e.preventDefault();if(busy||stale||(!files.length&&!asset)||(mode==='append'&&!asset))return;setBusy(true);setError('');setProgress(0);try{
  const form=new FormData();form.append('mode',mode);if(mode==='slot')form.append('slot',String(slot));form.append('expectedImages',JSON.stringify(existing));if(asset)form.append('assetId',asset._id);else files.forEach(file=>form.append('images',file));
  const r=await api.put('/api/listings/'+encodeURIComponent(product._id)+'/images',form,{timeout:120000,onUploadProgress:ev=>{if(ev.total)setProgress(Math.round(ev.loaded*100/ev.total))}});
  clearCatalogCache();onSaved(r.data);toast.success(asset?'Shared original reused. Other product details unchanged.':'Product images replaced. Other product details unchanged.');
 }catch(e){
  if(e.response?.status===409){
   const latest=e.response.data?.currentImages;
   if(Array.isArray(latest)&&latest.every(url=>typeof url==='string')){
    setExisting(latest);setSlot(0);changeMode('all');
    setError('Product images changed. Review the updated images and choose again.');
   }else{
    setStale(true);setError('Product images changed. Close this dialog, refresh Products and reopen it before saving.');
   }
  }else setError(e.response?.data?.error||e.response?.data?.message||'Image change was not confirmed. Check the product before retrying.');
 }finally{setBusy(false)}}
 return <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="replace-title">
 <form onSubmit={save} className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-xl">
 <div className="flex items-center justify-between gap-3"><h3 id="replace-title" className="text-xl font-bold">Replace images</h3><button type="button" disabled={busy} onClick={onClose} aria-label="Close" className="rounded-full bg-gray-100 px-3 py-2">×</button></div>
 <p className="mt-2 font-semibold break-words">{product.title}</p><p className="text-xs text-gray-500 break-all">Product ID: {product._id}</p>
 <p className="mt-3 text-sm text-gray-600">Only the selected product images will change. Price, quantity tiers, title, description, SEO and product URL stay the same.</p>
 <h4 className="mt-4 mb-2 font-semibold">Current images</h4>
 <div className="flex flex-wrap gap-3">{existing.length?existing.map((url,i)=><div key={i} className="w-24 text-xs text-gray-500"><img src={url} alt={'Image '+(i+1)} className="h-24 w-24 rounded-lg bg-gray-100 object-contain" onError={e=>{e.currentTarget.style.visibility='hidden'}}/><span>Image {i+1}{i===0?' · Cover':''}</span>{url.includes('res.cloudinary.com/dadcprflr/')&&<span className="block text-red-600">Old cloud</span>}</div>):<span className="text-sm text-gray-500">No images yet</span>}</div>
 <fieldset disabled={busy} className="mt-4 space-y-3"><legend className="font-semibold">Replacement method</legend>
 <label className="flex gap-2 items-center"><input type="radio" name="replaceMode" checked={mode==='all'} onChange={()=>changeMode('all')}/>Replace all images (up to 4 uploads or 1 shared image)</label>
 {existing.length>0&&<label className="flex gap-2 items-center"><input type="radio" name="replaceMode" checked={mode==='slot'} onChange={()=>changeMode('slot')}/>Replace one image and keep others</label>}
 {existing.length<4&&<label className="flex gap-2 items-center"><input type="radio" name="replaceMode" checked={mode==='append'} onChange={()=>changeMode('append')}/>Add one shared image and keep the existing images</label>}
 {mode==='slot'&&<label className="block text-sm">Image to replace<select className="block w-full border rounded-lg p-2 mt-1" value={slot} onChange={e=>setSlot(Number(e.target.value))}>{existing.map((_,i)=><option key={i} value={i}>Image {i+1}{i===0?' (Cover)':''}</option>)}</select></label>}
 {mode!=='append'&&<label className="block text-sm font-semibold">Upload replacement files<input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple={mode==='all'} onChange={choose} className="block mt-2 w-full text-sm"/></label>}
 <MediaLibraryPicker allowUpload={false} disabled={busy||stale} onSelect={reuse}/>
 {asset&&<div role="status" className="rounded-lg bg-violet-50 p-2 text-sm">Selected shared original: <strong>{asset.name||"Artwork"}</strong>{mode==='all'&&existing.length>1&&<p>Saving will replace all current images with this one image.</p>}{safeMediaUrls(asset.originalUrl,'image').preview&&<img src={safeMediaUrls(asset.originalUrl,'image').preview} alt="" className="mt-2 h-20 object-contain"/>}</div>}
 <div className="flex flex-wrap gap-2">{files.map((file,i)=><LocalPreview key={file.name+file.lastModified+i} file={file}/>)}</div>
 <p className="text-xs text-gray-500">First image is the cover. Upload in your desired order. Max 5 MB per file.</p></fieldset>
 {error&&<p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
 {busy&&<p role="status" className="mt-3 text-sm">{progress===100?'Saving images…':'Uploading '+progress+'%'}</p>}
 <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={onClose} className="border rounded-lg px-4 py-2">Cancel</button><button type="submit" disabled={busy||stale||(!files.length&&!asset)||(mode==='append'&&!asset)} className="rounded-lg bg-[#128C7E] text-white px-4 py-2 font-semibold disabled:opacity-50">{busy?'Saving…':'Save image changes'}</button></div>
 </form></div>
}
