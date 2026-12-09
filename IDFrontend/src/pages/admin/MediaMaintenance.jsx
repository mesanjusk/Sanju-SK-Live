import {useState} from 'react';
import {Alert,Box,Button,Stack,Typography,TextField,Paper,Table,TableBody,TableRow,TableCell,MenuItem} from '@mui/material';
import api from '../../api';
const labels={calendarArtwork:'Unapproved legacy calendar artwork',approvedArtwork:'Approved legacy artwork (protected)',calendarProducts:'Calendar product images',centreLogos:'Centres with legacy logos',listings:'Products with non-Cloudinary image references',listingReferences:'Non-Cloudinary listing image references',publicImages:'Registered public images',publicVideos:'Registered public videos',privateMedia:'Registered private assets'};

const scopes={library:'Shared library and storefront',print:'Print templates and order artwork',calendar:'Calendar artwork and logos',invitationCatalog:'Wedding PDF and E-Invite themes',invitationPersonal:'Customer invitation media'};
const classes={currentCloudinaryPublic:'Shared account, public delivery',currentCloudinaryProtected:'Shared account, protected delivery',
 otherCloudinary:'Other Cloudinary account',external:'External URL',inline:'Inline data',static:'Site-relative path',unsupported:'Unsupported value',
 identifier:'Stored identifier',binary:'Stored bytes',missing:'Missing or invalid URL value'};

function DependencyInventory(){
 const [scope,setScope]=useState('library'),[report,setReport]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function scan(){
  setBusy(true);setError('');setReport(null);
  try{
   const result=await api.get('/api/media-maintenance/dependencies',{params:{scope},timeout:60000});
   setReport(result.data);
  }catch(e){setError(e.response?.data?.message||'The read-only inventory could not finish.')}
  finally{setBusy(false)}
 }
 return <Paper variant="outlined" sx={{p:2}}><Stack spacing={2}>
  <Typography fontWeight={700}>Read-only media dependency sample</Typography>
  <Alert severity="info">Counts cover selected media fields in up to 50 records per collection (5 for Calendar because old artwork can be large). This is not a complete audit. Zero does not mean unused, and no result authorizes removal.</Alert>
  <Stack direction={{xs:'column',sm:'row'}} spacing={1}>
   <TextField select size="small" label="Inventory area" value={scope} disabled={busy} onChange={e=>{setScope(e.target.value);setReport(null);setError('')}} sx={{minWidth:{sm:250}}}>
    {Object.entries(scopes).map(([key,label])=><MenuItem key={key} value={key}>{label}</MenuItem>)}
   </TextField>
   <Button variant="outlined" onClick={scan} disabled={busy}>{busy?'Counting…':'Count media references'}</Button>
  </Stack>
  {error&&<Alert severity="error">{error}</Alert>}
  {report&&<Stack spacing={1} aria-live="polite">
   <Typography variant="body2">Database: {report.database} · {new Date(report.sampledAt).toLocaleString()} {report.cached?'(recent sample)':''}</Typography>
   {Object.entries(report.collections).map(([name,collection])=><Box key={name} component="details" sx={{border:'1px solid',borderColor:'divider',p:1,borderRadius:1}}>
    <Box component="summary" sx={{cursor:'pointer',overflowWrap:'anywhere'}}>{name}: {collection.records} record{collection.records===1?'':'s'} sampled{collection.limitReached?' (more records exist)':''}</Box>
    {collection.records===0&&<Typography variant="caption">No records read; this does not establish whether the collection exists.</Typography>}
    {Object.entries(collection.fields).map(([field,stats])=><Box key={field} sx={{my:1,pl:1,overflowWrap:'anywhere'}}>
     <Typography variant="body2" fontWeight={600}>{field}: {stats.references} references</Typography>
     <Typography variant="caption" component="p">{Object.entries(stats.classes).map(([key,count])=>`${classes[key]||key}: ${count}`).join(' · ')||'No references found in the sample'}</Typography>
     {(stats.malformed>0||stats.truncatedArrays>0)&&<Typography variant="caption" color="warning.main">{stats.malformed} unexpected shapes · {stats.truncatedArrays} capped lists or maps</Typography>}
    </Box>)}
   </Box>)}
  </Stack>}
 </Stack></Paper>
}

function ProductUuidReadiness(){
 const [busy,setBusy]=useState(false),[report,setReport]=useState(null),[error,setError]=useState('');
 async function check(){
  setBusy(true);setError('');setReport(null);
  try{
   const result=await api.get('/api/media-maintenance/product-uuid-readiness',{timeout:10000});
   setReport(result.data);
  }catch(e){
   setError(e.response?.data?.target==='unverified'?'The configured catalogue database could not be verified.':'Could not verify catalogue ID readiness.');
  }finally{setBusy(false)}
 }
 const ready=report?.index==='ready'&&report?.runtimeRead==='verified';
 const outcome=ready?'The catalogue database and required unique index are verified.':
  report?.runtimeRead==='denied'?'The application cannot read the catalogue index metadata.':
  report?.runtimeRead==='unavailable'?'The application could not finish checking the catalogue indexes.':
  'The required unique catalogue index is missing or does not match.';
 return <Paper variant="outlined" sx={{p:2}}><Stack spacing={1} alignItems="flex-start">
  <Typography fontWeight={700}>Catalogue ID readiness</Typography>
  <Typography color="text.secondary">Checks the connected database and the product ID index. Does not edit products or create the index.</Typography>
  <Button variant="outlined" disabled={busy} onClick={check}>{busy?'Checking…':'Check catalogue ID readiness'}</Button>
  {error&&<Alert severity="error">{error}</Alert>}
  {report&&<Alert severity={ready?'success':'warning'}>{outcome}</Alert>}
 </Stack></Paper>
}

export default function MediaMaintenance(){
 const [data,setData]=useState(null),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[confirmation,setConfirmation]=useState('');
 async function run(action){
  setBusy(true);setError('');setStatus('');
  try{
   if(action==='probe'){await api.post('/api/media-maintenance/probe',{},{timeout:120000});setStatus('Authenticated Cloudinary upload, byte verification and removal of the synthetic probe passed.')}
   if(action==='reset'){const {data:result}=await api.post('/api/media-maintenance/reset',{digest:data.summary.digest,confirmation},{timeout:90000});setStatus('Cleared '+result.cleared+' records. Recovery backup: '+(result.runId||'none')+' (7 days).');setConfirmation('')}
   const r=await api.get('/api/media-maintenance/preview',{timeout:60000});setData(r.data);
  }catch(e){setError(e.response?.data?.message||'Maintenance action could not be verified. Refresh before retrying.');if(action==='reset')setData(null)}
  finally{setBusy(false)}
 }
 const verified=(data?.probeVerifiedUntil||0)>Date.now();
 return <Stack spacing={2} maxWidth={900}>
  <Typography variant="h5" fontWeight={700}>Media maintenance</Typography>
  <Typography color="text.secondary">Cloudinary stores originals. MongoDB stores references and business records.</Typography>
  <DependencyInventory/>
  <ProductUuidReadiness/>
  <Typography variant="h6">Existing maintenance actions</Typography>
  {error&&<Alert severity="error">{error}</Alert>}{status&&<Alert severity="success">{status}</Alert>}
  <Stack direction={{xs:'column',sm:'row'}} spacing={1}><Button variant="outlined" disabled={busy} onClick={()=>run('preview')}>Review reset inventory</Button><Button variant="contained" disabled={busy} onClick={()=>run('probe')}>Verify live Cloudinary</Button></Stack>
  {data&&<Paper variant="outlined" sx={{p:2}}><Typography fontWeight={600}>Database: {data.counts.database}</Typography><Table size="small"><TableBody>{Object.entries(labels).map(([key,label])=><TableRow key={key}><TableCell>{label}</TableCell><TableCell align="right">{data.counts[key]}</TableCell></TableRow>)}</TableBody></Table></Paper>}
  {data&&<Paper variant="outlined" sx={{p:2}}><Stack spacing={2}><Typography fontWeight={700}>Next reviewed reset batch</Typography><Alert severity="warning">Removes non-Cloudinary listing references, unapproved artwork, unregistered product images and inline centre logos only. Products, customers, orders and approved artwork remain. A seven-day recovery copy of changed media fields is saved in MongoDB within the same transaction.</Alert><Typography>{data.summary.records} records · {(data.summary.bytes/1048576).toFixed(2)} MB of selected fields</Typography>{Object.entries(data.summary.batch).map(([key,value])=><Typography key={key} variant="body2">{key}: {value}</Typography>)}<Typography variant="body2">{verified?'Live Cloudinary test verified for 15 minutes.':'Run the live Cloudinary test first.'}</Typography><TextField size="small" label="Type RESET REPLACEABLE MEDIA" value={confirmation} onChange={e=>setConfirmation(e.target.value)}/><Box><Button color="error" variant="contained" disabled={busy||!verified||!data.summary.records||confirmation!=='RESET REPLACEABLE MEDIA'} onClick={()=>run('reset')}>Reset reviewed batch</Button></Box><Typography variant="caption">Refresh and repeat for remaining batches. Other nested templates, invitation assets, and approved historical artwork require separate review.</Typography></Stack></Paper>}
 </Stack>
}
