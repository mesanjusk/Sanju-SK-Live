import {useEffect,useRef,useState} from 'react';
import {Alert,Box,Button,MenuItem,Stack,TextField,Typography} from '@mui/material';
import {artworkGeometry,artworkPdfGeometry,artworkUnits,convertArtworkDimension,imagePlacement,pngWithDpi,rasterPdf,sourceDpi} from '../../components/print/artworkExport.mjs';

const presets={'Visiting card':[3.6,2.1],'Sticker':[2,3],'Invitation':[4.25,5.5],'Wedding card':[4,6],'Large invitation':[6,9],'Poster':[18,12],'Calendar':[11,17],'Flex banner':[36,72],'Large flex':[96,48]};
const freshText=()=>({id:crypto.randomUUID(),text:'Your text',x:50,y:50,size:24,color:'#222222',font:'sans-serif',bold:false});
const fontFamily=f=>f==='serif'?'Georgia, "Noto Serif Devanagari", serif':'Arial, "Noto Sans Devanagari", sans-serif';
function canvasBlob(canvas,type,quality){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Export failed. Try a smaller size.')),type,quality));}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
export default function ArtworkStudio(){
 const [width,setWidth]=useState(4),[height,setHeight]=useState(6),[dpi,setDpi]=useState(300),[bleed,setBleed]=useState(0),[mode,setMode]=useState('fit'),[background,setBackground]=useState('#ffffff');
 const [unit,setUnit]=useState('in'),[cropMarks,setCropMarks]=useState(false);
 const [image,setImage]=useState(null),[layers,setLayers]=useState([]),[selected,setSelected]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const request=useRef(0),preview=useRef(null),drag=useRef(null);
 useEffect(()=>()=>{request.current++;},[]);
 let geo=null,geometryError='';try{geo=artworkGeometry(width,height,dpi,bleed,unit);}catch(e){geometryError=e.message;}
 const pdfGeometry=geo&&cropMarks?artworkPdfGeometry(geo,true):null;
 const active=layers.find(l=>l.id===selected);
 function changeUnit(next){
  if(next===unit)return;
  try{
   const w=convertArtworkDimension(width,unit,next),h=convertArtworkDimension(height,unit,next);
   setWidth(w);setHeight(h);setUnit(next);setError('');
  }catch(e){setError(e.message);}
 }
 function change(id,patch){setLayers(old=>old.map(l=>l.id===id?{...l,...patch}:l));}
 async function load(file){
  if(!file)return;
  const id=++request.current;setError('');
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>30*1024*1024){setError('Choose a PNG, JPEG or WebP image up to 30 MB.');return;}
  const url=URL.createObjectURL(file);
  try{
   const img=new Image();img.src=url;await img.decode();
   if(img.naturalWidth*img.naturalHeight>64_000_000)throw Error('Input exceeds the local preview limit. Reduce it first.');
   if(request.current===id)setImage(img);
  }catch(e){if(request.current===id)setError(e.message||'Image could not be decoded.');}
  finally{URL.revokeObjectURL(url);}
 }
 function paint(canvas,w,h){
  canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');
  ctx.fillStyle=background;ctx.fillRect(0,0,w,h);
  if(image){const p=imagePlacement(image.naturalWidth,image.naturalHeight,w,h,mode);ctx.imageSmoothingQuality='high';ctx.drawImage(image,p.x,p.y,p.w,p.h);}
  for(const layer of layers){
   ctx.fillStyle=layer.color;ctx.font=(layer.bold?'bold ':'')+(layer.size/72/geo.widthIn*w)+'px '+fontFamily(layer.font);
   ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(layer.text,layer.x*w/100,layer.y*h/100);
  }
 }
 useEffect(()=>{
  if(!geo||!preview.current)return;
  const scale=Math.min(800/geo.px,650/geo.py,1);
  paint(preview.current,Math.max(1,Math.round(geo.px*scale)),Math.max(1,Math.round(geo.py*scale)));
 },[geo?.px,geo?.py,geo?.widthIn,image,mode,background,layers]);
 function move(e){
  if(!drag.current)return;
  const rect=e.currentTarget.getBoundingClientRect(),{id}=drag.current;
  change(id,{x:Math.max(0,Math.min(100,(e.clientX-rect.left)/rect.width*100)),y:Math.max(0,Math.min(100,(e.clientY-rect.top)/rect.height*100))});
 }
 async function exportFile(format){
  if(!geo?.withinLimit||busy)return;
  setBusy(true);setError('');
  const canvas=document.createElement('canvas');
  try{
   await document.fonts?.ready;paint(canvas,geo.px,geo.py);
   const png=format==='png',blob=await canvasBlob(canvas,png?'image/png':'image/jpeg',.98);
   const data=await blob.arrayBuffer();
   download(png?pngWithDpi(data,geo.dpi):rasterPdf(data,geo,{cropMarks}),'sk-artwork-'+geo.px+'x'+geo.py+'.'+format);
  }catch(e){setError(e.message||'Export failed.');}
  finally{canvas.width=0;canvas.height=0;setBusy(false);}
 }
 return <Box sx={{p:2,maxWidth:1350,mx:'auto'}}>
  <Typography variant="h5" fontWeight={800}>SK Design Studio · AI Artwork & Print</Typography>
  <Typography color="text.secondary" sx={{mb:2}}>Import ChatGPT artwork, add editable text and export to exact physical dimensions. Local working session only; no paid AI calls or upload.</Typography>
  <Stack gap={2}>
   {(error||geometryError)&&<Alert severity="error">{error||geometryError}</Alert>}
   <Stack direction="row" flexWrap="wrap" gap={1}>
    <Button component="label" variant="contained" disabled={busy}>Import artwork<input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{load(e.target.files?.[0]);e.target.value='';}}/></Button>
    <Button disabled={!image||busy} onClick={()=>{request.current++;setImage(null);}}>Remove artwork</Button>
    <TextField select size="small" label="Size preset" value="" sx={{minWidth:160}} onChange={e=>{const p=presets[e.target.value];if(p){setWidth(convertArtworkDimension(p[0],'in',unit));setHeight(convertArtworkDimension(p[1],'in',unit));}}}>
     <MenuItem value="">Custom size</MenuItem>{Object.keys(presets).map(k=><MenuItem key={k} value={k}>{k}</MenuItem>)}
    </TextField>
    <TextField select size="small" label="Trim unit" value={unit} onChange={e=>changeUnit(e.target.value)} sx={{minWidth:124}}>
     {artworkUnits.map(u=><MenuItem key={u} value={u}>{u}</MenuItem>)}
    </TextField>
    {[[`Trim width (${unit})`,width,setWidth],[`Trim height (${unit})`,height,setHeight],['Bleed per side (mm)',bleed,setBleed]].map(([label,value,set])=><TextField key={label} size="small" type="number" label={label} inputProps={{step:"any",min:0}} value={value} onChange={e=>set(e.target.value)} sx={{width:145}}/>)}
    <TextField select size="small" label="DPI" value={dpi} onChange={e=>setDpi(Number(e.target.value))}>{[72,100,150,300,600,864].map(d=><MenuItem key={d} value={d}>{d}</MenuItem>)}</TextField>
    <TextField select size="small" label="Image fit" value={mode} onChange={e=>setMode(e.target.value)}><MenuItem value="fit">Fit / no crop</MenuItem><MenuItem value="fill">Fill / crop</MenuItem></TextField>
    <label>Background <input type="color" value={background} onChange={e=>setBackground(e.target.value)}/></label>
   </Stack>
   {geo&&<Alert severity={!geo.withinLimit||image&&sourceDpi(image.naturalWidth,image.naturalHeight,geo,mode)<geo.dpi?'warning':'info'}>
    Trim: {width} × {height} {unit}. Output: {geo.px} × {geo.py} pixels including bleed. {image&&'Source effective DPI: '+sourceDpi(image.naturalWidth,image.naturalHeight,geo,mode)+'. '}
    {!geo.withinLimit?'This size exceeds the local export limit; reduce DPI or use a production workstation. ':' '}
    Resampling does not restore missing detail. Bleed is added to the canvas; check that artwork extends to its edges. RGB only; PDF is raster, not PDF/X.
   </Alert>}
   <Stack direction={{xs:'column',md:'row'}} gap={2} alignItems="flex-start">
    <Box sx={{flex:1,minWidth:0,width:'100%',p:2,bgcolor:'#e8e8ef',display:'flex',justifyContent:'center'}}>
     {geo&&<Box sx={{position:'relative',maxWidth:'100%',width:Math.max(1,Math.min(800,650*geo.px/geo.py)),touchAction:'none'}} onPointerMove={move} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}>
      <canvas ref={preview} style={{display:'block',width:'100%',height:'auto'}}/>
      {geo.bleed>0&&<Box sx={{position:'absolute',pointerEvents:'none',border:'1px dashed #e11d48',left:(geo.bleed/25.4/geo.widthIn*100)+'%',right:(geo.bleed/25.4/geo.widthIn*100)+'%',top:(geo.bleed/25.4/geo.heightIn*100)+'%',bottom:(geo.bleed/25.4/geo.heightIn*100)+'%'}}/>}
      {layers.map(l=><button key={l.id} type="button" aria-label={'Move '+l.text} onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);drag.current={id:l.id};setSelected(l.id);}} onClick={()=>setSelected(l.id)} style={{position:'absolute',left:l.x+'%',top:l.y+'%',transform:'translate(-50%,-50%)',background:'transparent',border:l.id===selected?'1px dashed #7c3aed':'1px solid transparent',width:32,height:24,cursor:'move',touchAction:'none'}}/>)}
     </Box>}
    </Box>
    <Box sx={{width:{xs:'100%',md:300},border:'1px solid #ddd',p:2,borderRadius:2}}>
     <Typography fontWeight={700}>Text layers</Typography>
     <Button disabled={layers.length>=30} onClick={()=>{const l=freshText();setLayers(old=>[...old,l]);setSelected(l.id);}}>+ Add editable text</Button>
     <Stack gap={1}>{layers.map(l=><Button key={l.id} variant={l.id===selected?'contained':'outlined'} onClick={()=>setSelected(l.id)}>{l.text.slice(0,50)||'Empty text'}</Button>)}</Stack>
     {active&&<Stack gap={1} sx={{mt:2}}>
      <TextField label="Text" value={active.text} inputProps={{maxLength:200}} onChange={e=>change(active.id,{text:e.target.value})}/>
      <TextField label="Font size (pt)" type="number" value={active.size} onChange={e=>change(active.id,{size:Math.max(1,Math.min(720,Number(e.target.value)||1))})}/>
      <TextField select label="Font" value={active.font} onChange={e=>change(active.id,{font:e.target.value})}><MenuItem value="sans-serif">Sans serif</MenuItem><MenuItem value="serif">Serif</MenuItem></TextField>
      <label>Colour <input type="color" value={active.color} onChange={e=>change(active.id,{color:e.target.value})}/></label>
      <label><input type="checkbox" checked={active.bold} onChange={e=>change(active.id,{bold:e.target.checked})}/> Bold</label>
      <Button color="error" onClick={()=>{setLayers(old=>old.filter(l=>l.id!==active.id));setSelected('');}}>Remove text layer</Button>
     </Stack>}
    </Box>
   </Stack>
   <Stack direction="row" gap={1} flexWrap="wrap">
    <Button variant="contained" disabled={!geo?.withinLimit||busy} onClick={()=>exportFile('png')}>Download PNG</Button>
    <Button variant="outlined" disabled={!geo?.withinLimit||busy} onClick={()=>exportFile('pdf')}>Download RGB PDF</Button>
   </Stack>
   <Stack direction="row" gap={1} alignItems="center">
    <label><input type="checkbox" checked={cropMarks} onChange={e=>setCropMarks(e.target.checked)} disabled={busy}/> Add crop marks to RGB PDF</label>
    {pdfGeometry&&<svg width="70" height="70" role="img" aria-label="PDF guide preview with crop marks outside the artwork" viewBox={pdfGeometry.media.join(' ')}>
     <rect width={pdfGeometry.media[2]} height={pdfGeometry.media[3]} fill="#fff" stroke="#777" vectorEffect="non-scaling-stroke"/>
     <rect x={pdfGeometry.margin} y={pdfGeometry.margin} width={pdfGeometry.w} height={pdfGeometry.h} fill="#e9e0f8"/>
     {pdfGeometry.marks.map(([x1,y1,x2,y2],i)=><line key={i} {...{x1,y1,x2,y2}} stroke="#222" vectorEffect="non-scaling-stroke"/>)}
    </svg>}
    {cropMarks&&<Typography variant="caption">Adds 8 mm outside the artwork on each side of the PDF. Trim, bleed artwork, and PNG are unchanged.</Typography>}
   </Stack>
   <Typography variant="caption">Imported text is flattened; use text-free backgrounds for editable names. Red dashed line marks trim when bleed is configured. Check actual-size print and fonts before production. Work is not saved when leaving this page.</Typography>
  </Stack>
 </Box>;
}
