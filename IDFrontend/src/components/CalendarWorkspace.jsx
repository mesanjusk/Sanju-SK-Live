import {useState} from 'react';
import {Box,Button,Typography,Alert,Stack} from '@mui/material';
import api from '../api';
const origin='https://sk-calendar.onrender.com';
export default function CalendarWorkspace(){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function open(){setBusy(true);setError('');try{
 const r=await api.post('/api/calendar-auth/issue',{}, {timeout:20000});if(!r.data?.token)throw Error('Calendar sign-in unavailable');
 const form=document.createElement('form');form.method='POST';form.action=origin+'/api/admin/sso';
 const field=document.createElement('input');field.type='hidden';field.name='token';field.value=r.data.token;form.appendChild(field);document.body.appendChild(form);form.submit();
 }catch{setError('Could not establish a calendar session. Use the direct workspace link or sign in again.');setBusy(false)}}
 return <Box sx={{p:3,maxWidth:850}}><Typography variant="h5" fontWeight={800}>SK Calendar workspace</Typography><Typography sx={{my:2}}>Manage private centre links, table and wall calendars, artwork approvals, package prices, WhatsApp orders and duplex production.</Typography>{error&&<Alert severity="warning">{error}</Alert>}<Stack direction={{xs:'column',sm:'row'}} spacing={2}><Button variant="contained" disabled={busy} onClick={open}>{busy?'Signing in…':'Open calendar with admin account'}</Button><Button variant="outlined" href={origin+'/admin'}>Direct calendar workspace</Button></Stack></Box>
}
