// Persist named presets only. No customer-supplied CSS, fonts or geometry.
export const calendarTextColours=[
 ['default','Design default'],['ink','Black'],['navy','Navy'],['maroon','Maroon'],['white','White'],['gold','Gold'],
];
export const calendarTextStyles=[
 ['default','Design default'],['bold','Bold'],['italic','Italic'],['bold-italic','Bold italic'],
];
const colours={ink:'#171717',navy:'#172554',maroon:'#7f1d1d',white:'#ffffff',gold:'#ffcf1d'};
const styles={bold:{fontWeight:700},italic:{fontStyle:'italic',fontWeight:400},'bold-italic':{fontWeight:700,fontStyle:'italic'}};

export function normalizeCalendarText(input){
 const choice=(value,options)=>options.some(([id])=>id===value)?value:'default';
 return Object.fromEntries(['header','footer'].map(section=>[section,{
  colour:choice(input?.[section]?.colour,calendarTextColours),
  style:choice(input?.[section]?.style,calendarTextStyles),
 }]));
}

export function calendarTextAppearance(input,section){
 const {colour,style}=normalizeCalendarText(input)[section==='footer'?'footer':'header'];
 return {...(Object.hasOwn(colours,colour)?{color:colours[colour]}:{}),...(Object.hasOwn(styles,style)?styles[style]:{})};
}

export function calendarTextInstructions(input,section){
 const {colour,style}=normalizeCalendarText(input)[section==='footer'?'footer':'header'];
 const label=(rows,id)=>rows.find(([key])=>key===id)[1];
 return [colour!=='default'?'text colour: '+label(calendarTextColours,colour):'',style!=='default'?'text style: '+label(calendarTextStyles,style):''].filter(Boolean).join(', ');
}

export function calendarEnquirySection(details,input,section){
 const zone=section==='footer'?'footer':'header';
 const title=zone==='footer'?'Footer':'Header';
 const line=(key,limit)=>typeof details?.[key]==='string'
  ?details[key].replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,limit).trim():'';
 const text=[line('name',100),line('address',180),line('phone',30)].filter(Boolean);
 if(!text.length)return [];
 const preferences=calendarTextInstructions(input,zone);
 return [title+': '+text.join(' · '),...(preferences?[title+' '+preferences]:[])];
}

const allowed=['centerName','address','phone','translations','headerLanguage','footerLanguage','language',
 'headers','headerSelection','headerMode','schools','schoolSelection','footerMode','textStyles'];

// Text saves and resets are nested-field updates, never a replacement of
// the center's branding record. Existing logo bytes/references stay intact.
export function calendarCustomerTextUpdate(type,validated,{reset=false,now=new Date()}={}){
 const scope=type==='wall'?'wallDetails':'details',stamp=type==='wall'?'wallUpdatedAt':'updatedAt';
 if(reset)return {$unset:{...Object.fromEntries(allowed.map(key=>[scope+'.'+key,''])),[stamp]:''}};
 const fields=Object.fromEntries(allowed.filter(key=>Object.hasOwn(validated,key)).map(key=>[
  scope+'.'+key,key==='textStyles'?normalizeCalendarText(validated[key]):validated[key],
 ]));
 return {$set:{...fields,[stamp]:now}};
}

const reviewRupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });

// Public quote preview only. It has no order reference and does not call the
// centre checkout API. The rendered text is exactly what the link will open.
export function publicCalendarReview({ design, year, selected, details, textStyles }){
 const pkg=selected ? {qty:selected.qty,priceLabel:reviewRupees.format(selected.price)} : null;
 const message=[
  'Hi SK Digital, I would like to order a personalised calendar.',
  design+' · '+year,
  pkg ? 'Quantity: '+pkg.qty+' pcs · Package price: '+pkg.priceLabel : 'Please send quantity and pricing options.',
  ...calendarEnquirySection(details?.Header,textStyles,'header'),
  ...calendarEnquirySection(details?.Footer,textStyles,'footer'),
 ].join('\n');
 return {design,year,package:pkg,message};
}
