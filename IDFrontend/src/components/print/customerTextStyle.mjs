const hex=/^#[a-f0-9]{6}$/;
const record=value=>value && typeof value==='object' && !Array.isArray(value);

export function customerStyleOptions(field){
 const raw=field?.customerStyle;
 if(!record(raw))return {};
 const colors=Array.isArray(raw.colors)
  ? [...new Set(raw.colors.filter(value=>typeof value==='string'&&hex.test(value)))].slice(0,8) : [];
 return {...(colors.length?{colors}:{}),...(raw.allowBold===true?{allowBold:true}:{}),
  ...(raw.allowItalic===true?{allowItalic:true}:{})};
}

export function fieldCustomerStyle(field,input){
 if(!record(input))return {};
 const options=customerStyleOptions(field);
 return {
  ...(typeof input.color==='string'&&options.colors?.includes(input.color)?{color:input.color}:{}),
  ...(options.allowBold&&typeof input.bold==='boolean'?{bold:input.bold}:{}),
  ...(options.allowItalic&&typeof input.italic==='boolean'?{italic:input.italic}:{}),
 };
}

export function designStyles(template,candidate){
 if(!record(candidate))return {};
 return Object.fromEntries(template.pages.flatMap(page=>page.fields).flatMap(field=>{
  if(!Object.hasOwn(candidate,field.id))return [];
  const style=fieldCustomerStyle(field,candidate[field.id]);
  return Object.keys(style).length?[[field.id,style]]:[];
 }));
}
