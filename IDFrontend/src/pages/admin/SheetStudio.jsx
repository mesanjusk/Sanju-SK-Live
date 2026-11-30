import {useMemo,useState} from 'react';
import {Alert,Box,Button,MenuItem,Stack,TextField,Typography,Checkbox,FormControlLabel} from '@mui/material';
import {defaults,paperSizes,sheetGeometry,planSides} from '../../components/print/sheetGeometry.mjs';
import {pageSvg} from '../../components/print/templateRender.mjs';
const fmt=n=>Number(n.toFixed(2));
function marks(x,y,w,h){const d=2,a=.5;return '<path d="M'+(x-d)+' '+y+'H'+(x-a)+' M'+x+' '+(y-d)+'V'+(y-a)+' M'+(x+w+a)+' '+y+'H'+(x+w+d)+' M'+(x+w)+' '+(y-d)+'V'+(y-a)+' M'+(x-d)+' '+(y+h)+'H'+(x-a)+' M'+x+' '+(y+h+a)+'V'+(y+h+d)+' M'+(x+w+a)+' '+(y+h)+'H'+(x+w+d)+' M'+(x+w)+' '+(y+h+a)+'V'+(y+h+d)+'" fill="none" stroke="#000" stroke-width=".15"/>';}
function sheetSvg(design,g,side,prefix,physical=false){
 const t=design.template,page=t.pages[side.page];
 const elements=side.slots.map((s,i)=>{
 const art=pageSvg(t,page,design.values,true,prefix+'-'+i).replace(/width="[^"]+" height="[^"]+" style=/,'width="'+g.sourceW+'" height="'+g.sourceH+'" style=');
 const transform='translate('+s.x+' '+s.y+')'+(g.rotate?' translate('+g.iw+' 0) rotate(90)':'');
 return '<g transform="'+transform+'">'+art+'</g>'+(g.crop?marks(s.x,s.y,g.iw,g.ih):'');
 }).join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+g.w+' '+g.h+'" width="'+(physical?g.w+'mm':'100%')+'" height="'+(physical?g.h+'mm':'100%')+'" style="display:block;background:white">'+elements+'</svg>';
}
function openPrint(design,g,plan){
 const w=window.open('','_blank');if(!w)return false;w.opener=null;
 w.document.open();w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>SK sheet imposition</title><style>@page{size:'+g.w+'mm '+g.h+'mm;margin:0}body{margin:0}section{width:'+g.w+'mm;height:'+g.h+'mm;break-after:page;overflow:hidden}section:last-child{break-after:auto}button,p{margin:12px}@media print{button,p{display:none}}</style></head><body><button id="go" disabled>Print / Save PDF</button><p id="status">Checking artwork…</p>'+plan.sides.map((s,i)=>'<section>'+sheetSvg(design,g,s,'s'+i,true)+'</section>').join('')+'</body></html>');w.document.close();
 const images=design.template.pages.filter(p=>p.background).map(p=>new Promise((resolve,reject)=>{const img=new w.Image();img.onload=resolve;img.onerror=reject;img.src=p.background;}));
 Promise.all([...images,w.document.fonts.ready]).then(()=>{w.document.getElementById('go').disabled=false;w.document.getElementById('status').textContent='Use actual size / 100%, no margins, and matching duplex flip. Inspect a test sheet before production.';w.document.getElementById('go').onclick=()=>w.print();}).catch(()=>{w.document.getElementById('status').textContent='Artwork failed to load. Printing blocked.';});return true;
}
export default function SheetStudio({order}){
 const design=order.printDesign, [s,setS]=useState({...defaults,copies:Math.max(1,Number(order.quantity)||1)}),[start,setStart]=useState(0),[error,setError]=useState('');
 const {geo,plan,message}=useMemo(()=>{try{const geo=sheetGeometry(design.template,s),plan=planSides(design.template,geo,start);return {geo,plan,message:''};}catch(e){return {geo:null,plan:null,message:e.message}}},[design,s,start]);
 const update=(key,value)=>{setStart(0);setS(old=>({...old,[key]:value}))};
 const allowed=order.artworkStatus==='approved'&&order.approvalSource==='template';
 const num=[['rows','Rows'],['cols','Columns'],['margin','Margin mm'],['gapX','Horizontal gap mm'],['gapY','Vertical gap mm'],['copies','Pieces']];
 return <Box sx={{border:'1px solid #ddd',borderRadius:2,p:2,mt:2}}><Typography fontWeight={800}>Print studio · sheet layout</Typography><Typography variant="body2" color="text.secondary" sx={{mb:2}}>Original finished artwork size: {design.template.width} × {design.template.height} mm. No automatic scaling.</Typography>
 <Stack direction="row" flexWrap="wrap" gap={1}><TextField select size="small" label="Paper" value={s.paper} onChange={e=>update('paper',e.target.value)}>{[...Object.keys(paperSizes),'custom'].map(k=><MenuItem key={k} value={k}>{k==='12x18'?'12 × 18 inch':k}</MenuItem>)}</TextField><TextField select size="small" label="Orientation" value={s.orientation} onChange={e=>update('orientation',e.target.value)}>{['portrait','landscape'].map(k=><MenuItem key={k} value={k}>{k}</MenuItem>)}</TextField>{s.paper==='custom'&&[['customW','Width mm'],['customH','Height mm']].map(([k,l])=><TextField key={k} type="number" size="small" label={l} sx={{width:110}} value={s[k]} onChange={e=>update(k,e.target.value)}/>)}{num.map(([k,l])=><TextField key={k} label={l} size="small" type="number" sx={{width:115}} value={s[k]} onChange={e=>update(k,e.target.value)}/>)}</Stack>
 <Stack direction="row" flexWrap="wrap" gap={1} sx={{my:1}}>{[['rotate','Rotate artwork 90°'],['crop','Crop marks'],['duplex','Front/back duplex']].map(([k,l])=><FormControlLabel key={k} label={l} control={<Checkbox checked={s[k]} onChange={e=>update(k,e.target.checked)}/>}/>)}{s.duplex&&<TextField select size="small" label="Flip" value={s.flip} onChange={e=>update('flip',e.target.value)}>{['long','short'].map(k=><MenuItem key={k} value={k}>{k} edge</MenuItem>)}</TextField>}</Stack>
 {message&&<Alert severity="warning">{message}</Alert>}{error&&<Alert severity="error">{error}</Alert>}
 {geo&&plan&&<><Typography variant="body2" sx={{mb:1}}>{geo.capacity} per sheet · {geo.sheets} physical sheets · {geo.sides} printed sides · {fmt(geo.w)} × {fmt(geo.h)} mm</Typography><Box sx={{maxWidth:620,border:'1px solid #ccc',aspectRatio:geo.w+'/'+geo.h}} dangerouslySetInnerHTML={{__html:sheetSvg(design,geo,plan.sides[0],'preview')}}/>{geo.duplex&&plan.sides[1]&&<Box sx={{maxWidth:620,border:'1px solid #ccc',aspectRatio:geo.w+'/'+geo.h,mt:1}} dangerouslySetInnerHTML={{__html:sheetSvg(design,geo,plan.sides[1],'preview-back')}}/>}<Stack direction="row" gap={1} flexWrap="wrap" alignItems="center" sx={{mt:2}}><Button disabled={start===0} onClick={()=>setStart(Math.max(0,start-(plan.end-start)))}>Previous batch</Button><Typography variant="body2">Set {start+1}–{plan.end} / {geo.sets}</Typography><Button disabled={plan.end>=geo.sets} onClick={()=>setStart(plan.end)}>Next batch</Button><Button variant="contained" disabled={!allowed} onClick={()=>{setError('');if(!openPrint(design,geo,plan))setError('Allow popups to print.')}}>Print batch / Save PDF</Button></Stack></>}{!allowed&&<Alert severity="info" sx={{mt:1}}>Printing is enabled only for approved template artwork.</Alert>}</Box>
}
