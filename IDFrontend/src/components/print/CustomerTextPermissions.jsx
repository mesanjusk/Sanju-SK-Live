import { useState } from 'react';
import { Box, Button, Checkbox, FormControlLabel, Stack, Typography } from '@mui/material';
import { customerStyleOptions } from './customerTextStyle.mjs';

export default function CustomerTextPermissions({field,onChange}){
 const [color,setColor]=useState('#76508c');
 const options=customerStyleOptions(field);
 const colors=options.colors??[];
 const update=patch=>{
  const customerStyle=customerStyleOptions({customerStyle:{...options,...patch}});
  onChange(Object.keys(customerStyle).length?customerStyle:undefined);
 };
 return <Box component="fieldset" sx={{border:'1px solid #e4d8eb',borderRadius:2,p:1,mt:1}}>
  <Typography component="legend" variant="body2" sx={{fontWeight:700}}>Customer text permissions</Typography>
  <Typography variant="caption" color="text.secondary">Keep layout and artwork locked. Only choose which text styles a customer can use for this field.</Typography>
  <Stack direction="row" gap={1} flexWrap="wrap">
   <FormControlLabel label="Allow bold" control={<Checkbox checked={options.allowBold===true} onChange={e=>update({allowBold:e.target.checked})}/>}/>
   <FormControlLabel label="Allow italic" control={<Checkbox checked={options.allowItalic===true} onChange={e=>update({allowItalic:e.target.checked})}/>}/>
  </Stack>
  <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
   <label>Add customer colour <input aria-label={'Add colour for '+field.label} type="color" value={color} onChange={e=>setColor(e.target.value)}/></label>
   <Button size="small" disabled={colors.length>=8||colors.includes(color)} onClick={()=>update({colors:[...colors,color]})}>Add</Button>
   {!colors.length&&<Typography variant="caption">No colour choices enabled.</Typography>}
  </Stack>
  {!!colors.length&&<Stack component="ul" direction="row" gap={1} flexWrap="wrap" sx={{p:0,listStyle:'none'}}>
   {colors.map(choice=><li key={choice}>
    <Button size="small" aria-label={'Remove '+choice+' for '+field.label} onClick={()=>update({colors:colors.filter(value=>value!==choice)})}>
     <span style={{background:choice,width:12,height:12,display:'inline-block',border:'1px solid #777',marginRight:4}} aria-hidden="true"/>{choice} ×
    </Button>
   </li>)}
  </Stack>}
 </Box>;
}
