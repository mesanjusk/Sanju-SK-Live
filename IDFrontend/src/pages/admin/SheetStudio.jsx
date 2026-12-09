import {useEffect,useMemo,useRef,useState} from 'react';
import {Alert,Box,Button,MenuItem,Stack,TextField,Typography,Checkbox,FormControlLabel} from '@mui/material';
import {defaults,paperSizes,sheetGeometry,planSides,autoSheetSettings} from '../../components/print/sheetGeometry.mjs';
import {printSheetBatch,sheetSvg} from '../../components/print/sheetRender.mjs';
import {createPrintCheckpoint,forgetPrintCheckpoint,printResumeIdentity,readPrintCheckpoint,resolvePrintCheckpoint,sameCheckpointSettings,writePrintCheckpoint} from '../../components/print/printCheckpoint.mjs';
const fmt=n=>Number(n.toFixed(2));
export default function SheetStudio({order}){
 const design=order.printDesign, [s,setS]=useState({...defaults,copies:Math.max(1,Number(order.quantity)||1)}),[start,setStart]=useState(0),[error,setError]=useState('');
 const {geo,plan,message}=useMemo(()=>{try{const geo=sheetGeometry(design.template,s),plan=planSides(design.template,geo,start);return {geo,plan,message:''};}catch(e){return {geo:null,plan:null,message:e.message}}},[design,s,start]);
 const allowed=order.printArtworkAllowed===true&&order.approvalSource==='template';
 const scope=JSON.stringify(printResumeIdentity(order));
 const latest=useRef({scope,start,s});
 latest.current={scope,start,s};
 const mounted=useRef(false),checkpointAction=useRef(0);
 const [checkpoint,setCheckpoint]=useState(null),[checkpointStatus,setCheckpointStatus]=useState('');
 useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;}},[]);
 useEffect(()=>{
  let active=true;
  const action=++checkpointAction.current;
  setCheckpoint(null);
  setCheckpointStatus('');
  if(scope!=='null')resolvePrintCheckpoint(order,readPrintCheckpoint())
   .then(batch=>{if(active&&checkpointAction.current===action&&latest.current.scope===scope)setCheckpoint(batch?{...batch,scope}:null);});
  return ()=>{active=false;};
 },[order,scope]);
 const update=(key,value)=>{setStart(0);setError('');setCheckpointStatus('');setS(old=>({...old,[key]:value}))};
 const savedHere=checkpoint?.scope===scope&&checkpoint.start===start&&sameCheckpointSettings(checkpoint.settings,s);
 async function remember(){
  if(!allowed||scope==='null'||!plan)return;
  const action=++checkpointAction.current;
  const record=await createPrintCheckpoint(order,s,start);
  const checked=await resolvePrintCheckpoint(order,record);
  if(!mounted.current||checkpointAction.current!==action||latest.current.scope!==scope||latest.current.start!==start||latest.current.s!==s)return;
  if(!checked||!writePrintCheckpoint(record)){setCheckpointStatus('This browser could not remember the batch. You can still print it.');return;}
  setCheckpoint({...checked,scope});
  setCheckpointStatus('Batch position remembered in this tab for up to 2 hours. It was not marked as printed.');
 }
 async function resume(){
  const action=++checkpointAction.current;
  const checked=await resolvePrintCheckpoint(order,readPrintCheckpoint());
  if(!mounted.current||checkpointAction.current!==action||latest.current.scope!==scope||latest.current.start!==start||latest.current.s!==s)return;
  if(!checked){setCheckpoint(null);setCheckpointStatus('The saved batch has expired or no longer matches the approved artwork.');return;}
  setS(checked.settings);setStart(checked.start);
  setCheckpoint({...checked,scope});setError('');
  setCheckpointStatus('Saved batch reopened. Review it before printing.');
 }
 const num=[['rows','Rows'],['cols','Columns'],['margin','Margin mm'],['gapX','Horizontal gap mm'],['gapY','Vertical gap mm'],['copies','Pieces']];
 return <Box sx={{border:'1px solid #ddd',borderRadius:2,p:2,mt:2}}><Typography fontWeight={800}>Print studio · sheet layout</Typography><Typography variant="body2" color="text.secondary" sx={{mb:2}}>Original finished artwork size: {design.template.width} × {design.template.height} mm. No automatic scaling or bleed added.</Typography>
 <Stack direction="row" flexWrap="wrap" gap={1}><TextField select size="small" label="Paper" value={s.paper} onChange={e=>update('paper',e.target.value)}>{[...Object.keys(paperSizes),'custom'].map(k=><MenuItem key={k} value={k}>{k==='12x18'?'12 × 18 inch':k}</MenuItem>)}</TextField><TextField select size="small" label="Orientation" value={s.orientation} onChange={e=>update('orientation',e.target.value)}>{['portrait','landscape'].map(k=><MenuItem key={k} value={k}>{k}</MenuItem>)}</TextField>{s.paper==='custom'&&[['customW','Width mm'],['customH','Height mm']].map(([k,l])=><TextField key={k} type="number" size="small" label={l} sx={{width:110}} value={s[k]} onChange={e=>update(k,e.target.value)}/>)}{num.map(([k,l])=><TextField key={k} label={l} size="small" type="number" sx={{width:115}} value={s[k]} onChange={e=>update(k,e.target.value)}/>)}</Stack>
 <Stack direction="row" flexWrap="wrap" gap={1} sx={{my:1}}>{[['rotate','Rotate artwork 90°'],['crop','Crop marks'],['duplex','Front/back duplex']].map(([k,l])=><FormControlLabel key={k} label={l} control={<Checkbox checked={s[k]} onChange={e=>update(k,e.target.checked)}/>}/>)}{s.crop&&<TextField size="small" type="number" label="Crop marks: clearance mm" value={s.markClearance} onChange={e=>update('markClearance',e.target.value)}/>}{s.duplex&&<TextField select size="small" label="Flip" value={s.flip} onChange={e=>update('flip',e.target.value)}>{['long','short'].map(k=><MenuItem key={k} value={k}>{k} edge</MenuItem>)}</TextField>}</Stack>
 <Button variant="outlined" onClick={()=>{try{setS(autoSheetSettings(design.template,s));setStart(0);setError('');setCheckpointStatus('');}catch(e){setError(e.message)}}}>Auto fit (actual size)</Button>
 {message&&<Alert severity="warning">{message}</Alert>}{error&&<Alert severity="error">{error}</Alert>}
 {geo&&plan&&<><Typography variant="body2" sx={{mb:1}}>{geo.capacity} per sheet · {geo.sheets} physical sheets · {geo.sides} printed sides · {fmt(geo.w)} × {fmt(geo.h)} mm</Typography><Box sx={{maxWidth:620,border:'1px solid #ccc',aspectRatio:geo.w+'/'+geo.h}} dangerouslySetInnerHTML={{__html:sheetSvg(design,geo,plan.sides[0],'preview')}}/>{geo.duplex&&plan.sides[1]&&<Box sx={{maxWidth:620,border:'1px solid #ccc',aspectRatio:geo.w+'/'+geo.h,mt:1}} dangerouslySetInnerHTML={{__html:sheetSvg(design,geo,plan.sides[1],'preview-back')}}/>}<Stack direction="row" gap={1} flexWrap="wrap" alignItems="center" sx={{mt:2}}><Button disabled={plan.previousStart===null} onClick={()=>setStart(plan.previousStart)}>Previous batch</Button><Typography variant="body2">Sets {start+1}–{plan.end} of {geo.sets} · {plan.sheets} sheets in this batch</Typography><Button disabled={plan.nextStart===null} onClick={()=>setStart(plan.nextStart)}>Next batch</Button><Button variant="contained" disabled={!allowed} onClick={()=>{setError('');if(!printSheetBatch(design,geo,plan,savedHere?checkpoint.reference:undefined))setError('Allow popups to print.')}}>Print batch / Save PDF</Button></Stack>
 {allowed&&scope!=='null'&&<Stack direction="row" gap={1} flexWrap="wrap" alignItems="center" sx={{mt:1}}>
  <Button onClick={remember}>Remember this batch</Button>
  {checkpoint?.scope===scope&&<><Button onClick={resume}>Resume remembered batch</Button>
   <Button onClick={()=>{checkpointAction.current++;forgetPrintCheckpoint();setCheckpoint(null);setCheckpointStatus('Remembered batch cleared.');}}>Forget batch</Button></>}
  {savedHere&&<Typography variant="caption">Batch reference: {checkpoint.reference}</Typography>}
 </Stack>}
 {checkpointStatus&&<Typography role="status" variant="body2">{checkpointStatus}</Typography>}
 </>}{!allowed&&<Alert severity="info" sx={{mt:1}}>Printing is enabled after the current template proof is approved and released for production.</Alert>}</Box>
}
