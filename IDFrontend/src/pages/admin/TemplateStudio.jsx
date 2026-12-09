import {useEffect,useState} from 'react';
import {Alert,Box,Button,MenuItem,Stack,TextField,Typography,Checkbox,FormControlLabel} from '@mui/material';
import api from '../../api';
import MediaLibraryPicker from '../../components/MediaLibraryPicker';
import DesignPreview from '../../components/print/DesignPreview';
import CustomerTextPermissions from '../../components/print/CustomerTextPermissions';
const fresh=()=>({version:null,width:150,height:100,enabled:false,pages:[{background:'',color:'#ffffff',fields:[]}]});
const field=(t)=>({id:'f_'+crypto.randomUUID(),label:'Name',defaultValue:'Your name',x:5,y:5,w:Math.max(1,t.width-10),h:Math.min(15,t.height-5),fontSize:Math.min(5,t.height-5),align:'center',font:'sans',color:'#222222',maxLength:80,required:true});
export default function TemplateStudio(){const [products,setProducts]=useState([]),[id,setId]=useState(''),[t,setT]=useState(fresh),[loadedId,setLoadedId]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[bad,setBad]=useState(false);
 const product=products.find(p=>p._id===id);
 const ready=Boolean(id&&loadedId===id);
 useEffect(()=>{api.get('/api/listings').then(r=>setProducts(Array.isArray(r.data)?r.data:r.data?.result||[])).catch(()=>{setBad(true);setMsg('Cannot load products.')})},[]);
 useEffect(()=>{
  setLoadedId('');setMsg('');
  if(!id)return;
  let active=true;
  api.get('/api/print-templates/admin/'+id).then(({data})=>{
   if(!active)return;
   if(data.editBlocked){setBad(true);setMsg(data.editBlocked);return;}
   const saved=data.template;
   if(saved!==null&&(typeof saved?.version!=='string'||!saved.version)){
    setBad(true);setMsg('The saved template has no valid version. Ask an administrator to review it before editing.');return;
   }
   setT(saved===null?fresh():saved);
   setLoadedId(id);
  }).catch(()=>{if(active){setBad(true);setMsg('Cannot load saved template.')}});
  return()=>{active=false};
 },[id]);
 const update=(k,v)=>setT(x=>({...x,[k]:v}));
 const changePage=(i,fn)=>setT(x=>({...x,pages:x.pages.map((p,j)=>j===i?fn(p):p)}));
 const changeField=(i,j,k,v)=>changePage(i,p=>({...p,fields:p.fields.map((f,n)=>n===j?{...f,[k]:v}:f)}));
 const save=async()=>{if(!ready||busy)return;setBusy(true);setMsg('');try{const r=await api.put('/api/print-templates/admin/'+id,t);setT(r.data.template);setBad(false);setMsg('Template saved'+(r.data.template.enabled?' and published.': ' as draft.'));}catch(e){setBad(true);setMsg(e.response?.data?.message||'Save failed.')}finally{setBusy(false)}};
 return <Box sx={{p:2,maxWidth:1200,mx:'auto'}}><Typography variant="h5" fontWeight={800}>Design template builder</Typography><Typography sx={{mb:2}} color="text.secondary">Select any catalogue product. Use artwork without existing customer text; dimensions and field positions are in millimetres.</Typography>{msg&&<Alert severity={bad?'warning':'success'} sx={{mb:2}}>{msg}</Alert>}<TextField select fullWidth label="Product" value={id} onChange={e=>setId(e.target.value)} disabled={busy}><MenuItem value="">Choose a product</MenuItem>{products.map(p=><MenuItem key={p._id} value={p._id}>{p.title}</MenuItem>)}</TextField>{ready&&<Stack spacing={2} sx={{mt:2}}><Stack direction="row" gap={1}><TextField label="Width (mm)" type="number" value={t.width} onChange={e=>update('width',Number(e.target.value))}/><TextField label="Height (mm)" type="number" value={t.height} onChange={e=>update('height',Number(e.target.value))}/></Stack><DesignPreview template={t}/>{t.pages.map((page,i)=><Box key={i} sx={{border:'1px solid #ddd',p:2,borderRadius:2}}><Stack direction="row" justifyContent="space-between"><Typography fontWeight={700}>Page {i+1}</Typography><Button disabled={t.pages.length===1} onClick={()=>update('pages',t.pages.filter((_,j)=>j!==i))}>Remove page</Button></Stack><TextField select fullWidth label="Background artwork (product image)" value={page.background} onChange={e=>changePage(i,p=>({...p,background:e.target.value}))} sx={{my:1}}><MenuItem value="">Solid background</MenuItem>{[...new Set([...(product?.images||[]),...(page.background?[page.background]:[])])].map((url,j)=><MenuItem key={j} value={url}>Product image {j+1}</MenuItem>)}</TextField><MediaLibraryPicker disabled={busy} onSelect={asset=>changePage(i,p=>({...p,background:asset.originalUrl}))}/><label>Background colour <input type="color" value={page.color} onChange={e=>changePage(i,p=>({...p,color:e.target.value}))}/></label>{page.fields.map((f,j)=><Box key={f.id} sx={{borderTop:'1px solid #ddd',mt:2,pt:2}}><Stack direction="row" gap={1} flexWrap="wrap"><TextField size="small" label="Field label" value={f.label} onChange={e=>changeField(i,j,'label',e.target.value)}/><TextField size="small" label="Sample text" value={f.defaultValue} onChange={e=>changeField(i,j,'defaultValue',e.target.value)}/><Button color="error" onClick={()=>changePage(i,p=>({...p,fields:p.fields.filter((_,n)=>n!==j)}))}>Remove field</Button></Stack><Stack direction="row" gap={1} flexWrap="wrap" sx={{my:1}}>{[['x','Left'],['y','Top'],['w','Box width'],['h','Box height'],['fontSize','Font mm'],['maxLength','Max characters']].map(([k,label])=><TextField key={k} size="small" type="number" label={label} sx={{width:115}} value={f[k]} onChange={e=>changeField(i,j,k,Number(e.target.value))}/>)}</Stack><Stack direction="row" gap={1} flexWrap="wrap"><TextField select size="small" label="Alignment" value={f.align} onChange={e=>changeField(i,j,'align',e.target.value)}>{['left','center','right'].map(v=><MenuItem key={v} value={v}>{v}</MenuItem>)}</TextField><TextField select size="small" label="Font" value={f.font} onChange={e=>changeField(i,j,'font',e.target.value)}>{['sans','serif'].map(v=><MenuItem key={v} value={v}>{v}</MenuItem>)}</TextField><input aria-label="Text colour" type="color" value={f.color} onChange={e=>changeField(i,j,'color',e.target.value)}/><FormControlLabel label="Required" control={<Checkbox checked={f.required} onChange={e=>changeField(i,j,'required',e.target.checked)}/>}/></Stack><CustomerTextPermissions field={f} onChange={settings=>changeField(i,j,'customerStyle',settings)}/></Box>)}<Button disabled={page.fields.length>=40} onClick={()=>changePage(i,p=>({...p,fields:[...p.fields,field(t)]}))}>+ Add editable text</Button></Box>)}<Button disabled={t.pages.length>=12} onClick={()=>update('pages',[...t.pages,{background:'',color:'#ffffff',fields:[]}])}>+ Add page / back</Button><FormControlLabel label="Publish customer editor" control={<Checkbox checked={t.enabled} onChange={e=>update('enabled',e.target.checked)}/>}/><Button variant="contained" onClick={save} disabled={busy}>{busy?'Saving…':'Save template'}</Button></Stack>}</Box>
}
