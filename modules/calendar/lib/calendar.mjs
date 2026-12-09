import {normalizeCalendarText} from './text-personalization.mjs';

export const months = ['JANUARY','FEBRUARY','MARCH','APRIL','MAY','JUNE','JULY','AUGUST','SEPTEMBER','OCTOBER','NOVEMBER','DECEMBER'];
export function calendarRows(year, month) {
 const start = new Date(Date.UTC(year, month, 1)).getUTCDay();
 const count = new Date(Date.UTC(year, month+1, 0)).getUTCDate();
 return Array.from({length: Math.ceil((start+count)/7)}, (_,r) => Array.from({length:7},(_,c)=>{const d=r*7+c-start+1;return d>=1&&d<=count?d:null}));
}

export const hindiMonths=['जनवरी','फ़रवरी','मार्च','अप्रैल','मई','जून','जुलाई','अगस्त','सितंबर','अक्टूबर','नवंबर','दिसंबर'];
export const marathiMonths=['जानेवारी','फेब्रुवारी','मार्च','एप्रिल','मे','जून','जुलै','ऑगस्ट','सप्टेंबर','ऑक्टोबर','नोव्हेंबर','डिसेंबर'];
export const marathiWeekdays=['रवि','सोम','मंगळ','बुध','गुरु','शुक्र','शनि'];
export const calendarType=v=>v==='wall'?'wall':'table';
export const languageOf=v=>['hi','mr'].includes(v)?v:'en';
export const monthLabels=lang=>lang==='mr'?marathiMonths:lang==='hi'?hindiMonths:months;
export const dayLabels=lang=>lang==='mr'?marathiWeekdays:lang==='hi'?hindiWeekdays:weekdays;
export const localized=(entry,key,lang)=>lang==='en'?entry[key]||'':entry.translations?.[lang]?.[key]||entry[key]||'';
export const weekdays=['SUN','MON','TUE','WED','THU','FRI','SAT'];
export const hindiWeekdays=['रवि','सोम','मंगल','बुध','गुरु','शुक्र','शनि'];
export const MAX_SCHOOLS=25;
export const emptySchool={name:'',address:'',phone:''};
export const MAX_HEADERS=25;
export const emptyHeader={name:'',address:'',phone:''};
export const emptyDetails={translations:{},headers:[],headerSelection:'0',headerMode:'center',centerName:'',address:'',phone:'',schools:[],schoolSelection:'0',footerMode:'center',language:'en',logo:''};
export function normalizeDetails(input={}){
 const {schoolName,schoolAddress,schoolPhone,...rest}=input;
 const schools=Array.isArray(rest.schools)&&rest.schools.length?rest.schools.slice(0,MAX_SCHOOLS).map(s=>({...emptySchool,...s})):schoolName?[{name:schoolName,address:schoolAddress||'',phone:schoolPhone||''}]:[];
 const selection=rest.schoolSelection==='all'?'all':String(Math.min(Math.max(0,Number.parseInt(rest.schoolSelection,10)||0),Math.max(0,schools.length-1)));
 const headers=Array.isArray(rest.headers)?rest.headers.slice(0,MAX_HEADERS).map(h=>({...emptyHeader,...h})):[];
 const headerSelection=rest.headerSelection==='all'?'all':String(Math.min(Math.max(0,Number.parseInt(rest.headerSelection,10)||0),Math.max(0,headers.length-1)));
 return {...emptyDetails,...rest,headers,headerSelection,headerMode:['center','custom','blank'].includes(rest.headerMode)?rest.headerMode:'center',schools,schoolSelection:selection,footerMode:['center','school','blank'].includes(rest.footerMode)?rest.footerMode:'center',language:languageOf(rest.language),headerLanguage:languageOf(rest.headerLanguage??rest.language),footerLanguage:languageOf(rest.footerLanguage??rest.language),textStyles:normalizeCalendarText(rest.textStyles)};
}
export function footerEntries(input){
 const d=normalizeDetails(input);
 if(d.footerMode==='blank')return [];
 if(d.footerMode==='school')return (d.schoolSelection==='all'?d.schools:[d.schools[Number(d.schoolSelection)]]).filter(s=>s&&localized(s,'name',d.footerLanguage).trim()).map(s=>({...s,name:localized(s,'name',d.footerLanguage),address:s.address}));
 return [{name:localized(d,'centerName',d.footerLanguage),address:d.address,phone:d.phone}];
}
export function removeSchool(input,index){
 const d=normalizeDetails(input);
 if(index<0||index>=d.schools.length)return d;
 const schools=d.schools.filter((_,i)=>i!==index);
 let selection=d.schoolSelection;
 if(selection!=='all'){const i=Number(selection);selection=String(Math.max(0,Math.min(i>index?i-1:i,schools.length-1)))}
 return {...d,schools,schoolSelection:selection};
}

export function headerEntries(input){
 const d=normalizeDetails(input);
 if(d.headerMode==='blank')return [];
 if(d.headerMode==='custom')return (d.headerSelection==='all'?d.headers:[d.headers[Number(d.headerSelection)]]).filter(h=>h&&localized(h,'name',d.headerLanguage).trim()).map(h=>({...h,name:localized(h,'name',d.headerLanguage),address:h.address}));
 return [{name:localized(d,'centerName',d.headerLanguage),address:d.address,phone:d.phone}];
}
export function removeHeader(input,index){
 const d=normalizeDetails(input);
 if(index<0||index>=d.headers.length)return d;
 const headers=d.headers.filter((_,i)=>i!==index);
 let selection=d.headerSelection;
 if(selection!=='all'){const i=Number(selection);selection=String(Math.max(0,Math.min(i>index?i-1:i,headers.length-1)))}
 return {...d,headers,headerSelection:selection};
}
