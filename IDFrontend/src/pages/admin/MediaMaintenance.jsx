import {useEffect,useState} from 'react';
import {Alert,Box,Button,Stack,Typography,TextField,Paper,Table,TableBody,TableRow,TableCell} from '@mui/material';
import api from '../../api';
const labels={calendarArtwork:'Unapproved legacy calendar artwork',approvedArtwork:'Approved legacy artwork (protected)',calendarProducts:'Calendar product images',centreLogos:'Centres with legacy logos',listings:'Products with non-Cloudinary image references',listingReferences:'Non-Cloudinary listing image references',publicImages:'Registered public images',publicVideos:'Registered public videos',privateMedia:'Registered private assets'};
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
 useEffect(()=>{run('preview')},[]);
 const verified=(data?.probeVerifiedUntil||0)>Date.now();
 return <Stack spacing={2} maxWidth={900}>
  <Typography variant="h5" fontWeight={700}>Media maintenance</Typography>
  <Typography color="text.secondary">Cloudinary stores originals. MongoDB stores references and business records. This tool removes replaceable legacy media in small reviewed batches.</Typography>
  {error&&<Alert severity="error">{error}</Alert>}{status&&<Alert severity="success">{status}</Alert>}
  <Stack direction={{xs:'column',sm:'row'}} spacing={1}><Button variant="outlined" disabled={busy} onClick={()=>run('preview')}>Refresh inventory</Button><Button variant="contained" disabled={busy} onClick={()=>run('probe')}>Verify live Cloudinary</Button></Stack>
  {data&&<Paper variant="outlined" sx={{p:2}}><Typography fontWeight={600}>Database: {data.counts.database}</Typography><Table size="small"><TableBody>{Object.entries(labels).map(([key,label])=><TableRow key={key}><TableCell>{label}</TableCell><TableCell align="right">{data.counts[key]}</TableCell></TableRow>)}</TableBody></Table></Paper>}
  {data&&<Paper variant="outlined" sx={{p:2}}><Stack spacing={2}><Typography fontWeight={700}>Next reviewed reset batch</Typography><Alert severity="warning">Removes non-Cloudinary listing references, unapproved artwork, unregistered product images and inline centre logos only. Products, customers, orders and approved artwork remain. A seven-day recovery copy of changed media fields is saved in MongoDB within the same transaction.</Alert><Typography>{data.summary.records} records · {(data.summary.bytes/1048576).toFixed(2)} MB of selected fields</Typography>{Object.entries(data.summary.batch).map(([key,value])=><Typography key={key} variant="body2">{key}: {value}</Typography>)}<Typography variant="body2">{verified?'Live Cloudinary test verified for 15 minutes.':'Run the live Cloudinary test first.'}</Typography><TextField size="small" label="Type RESET REPLACEABLE MEDIA" value={confirmation} onChange={e=>setConfirmation(e.target.value)}/><Box><Button color="error" variant="contained" disabled={busy||!verified||!data.summary.records||confirmation!=='RESET REPLACEABLE MEDIA'} onClick={()=>run('reset')}>Reset reviewed batch</Button></Box><Typography variant="caption">Refresh and repeat for remaining batches. Other nested templates, invitation assets, and approved historical artwork require separate review.</Typography></Stack></Paper>}
 </Stack>
}
