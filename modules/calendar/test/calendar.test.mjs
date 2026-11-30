import test from 'node:test';import assert from 'node:assert/strict';import {calendarRows,footerEntries,emptyDetails,normalizeDetails,removeSchool,headerEntries,removeHeader} from '../lib/calendar.mjs';
test('January 2026 begins Thursday',()=>assert.deepEqual(calendarRows(2026,0)[0],[null,null,null,null,1,2,3]));
test('January 2027 begins Friday',()=>assert.deepEqual(calendarRows(2027,0)[0],[null,null,null,null,null,1,2]));
test('all dates present for every month in 2027',()=>{for(let m=0;m<12;m++){const actual=calendarRows(2027,m).flat().filter(Boolean);const n=new Date(Date.UTC(2027,m+1,0)).getUTCDate();assert.deepEqual(actual,Array.from({length:n},(_,i)=>i+1))}});
test('leap year',()=>assert.equal(calendarRows(2028,1).flat().filter(Boolean).length,29));

const d={...emptyDetails,centerName:'Centre',address:'A',phone:'123',schools:[{name:'विद्यालय एक',address:'B',phone:'456'},{name:'Second School',address:'C',phone:'789'}]};
test('centre footer remains the default',()=>assert.equal(footerEntries(d)[0].name,'Centre'));
test('blank footer has no text',()=>assert.deepEqual(footerEntries({...d,footerMode:'blank'}),[]));
test('choose one school or all schools',()=>{assert.equal(footerEntries({...d,footerMode:'school',schoolSelection:'1'})[0].name,'Second School');assert.equal(footerEntries({...d,footerMode:'school',schoolSelection:'all'}).length,2)});
test('legacy single school saved records migrate',()=>assert.deepEqual(footerEntries({footerMode:'school',schoolName:'Old School',schoolAddress:'X',schoolPhone:'Y'}),[{name:'Old School',address:'X',phone:'Y'}]));
test('removal keeps selected school when preceding entry is removed',()=>{const x=removeSchool({...d,footerMode:'school',schoolSelection:'1'},0);assert.equal(footerEntries(x)[0].name,'Second School')});
test('Hindi data and language preserved',()=>{const x=normalizeDetails({...d,language:'hi',centerName:'ज्ञान केंद्र'});assert.equal(x.language,'hi');assert.equal(x.centerName,'ज्ञान केंद्र');assert.equal(x.schools[0].name,'विद्यालय एक')});

test('header defaults to original centre details',()=>assert.deepEqual(headerEntries(d),[{name:'Centre',address:'A',phone:'123'}]));
test('blank header leaves footer unchanged',()=>{const x={...d,headerMode:'blank',footerMode:'school',schoolSelection:'1'};assert.deepEqual(headerEntries(x),[]);assert.equal(footerEntries(x)[0].name,'Second School')});
test('custom header accepts Hindi and independent selection',()=>{const x={...d,headerMode:'custom',headers:[{name:'ज्ञान केंद्र',address:'गोंदिया',phone:'123'},{name:'ABC Centre',address:'B',phone:'456'}],headerSelection:'1',footerMode:'school',schoolSelection:'0'};assert.equal(headerEntries(x)[0].name,'ABC Centre');assert.equal(footerEntries(x)[0].name,'विद्यालय एक');assert.equal(headerEntries({...x,headerSelection:'all'}).length,2);assert.equal(headerEntries(removeHeader(x,0))[0].name,'ABC Centre')});
test('header selection survives normalization and old records default to centre',()=>{assert.equal(normalizeDetails({centerName:'Legacy'}).headerMode,'center');assert.equal(normalizeDetails({headers:[{name:'A'}],headerSelection:'all'}).headerSelection,'all')});

test('25 entries supported in both header and footer',()=>{const entries=Array.from({length:26},(_,i)=>({name:'School '+(i+1),address:'',phone:''}));const x=normalizeDetails({schools:entries,headers:entries,footerMode:'school',headerMode:'custom',schoolSelection:'all',headerSelection:'all'});assert.equal(footerEntries(x).length,25);assert.equal(headerEntries(x).length,25);assert.equal(footerEntries({...x,schoolSelection:'24'})[0].name,'School 25');assert.equal(headerEntries({...x,headerSelection:'24'})[0].name,'School 25')});

test('Marathi and Hindi translations use independent variants without replacing English',()=>{const d={centerName:'Aditya Computers',address:'Gondia',language:'mr',translations:{mr:{centerName:'आदित्य कॉम्प्युटर्स'},hi:{centerName:'आदित्य कंप्यूटर्स'}}};assert.equal(headerEntries(d)[0].name,'आदित्य कॉम्प्युटर्स');assert.equal(footerEntries({...d,language:'hi'})[0].name,'आदित्य कंप्यूटर्स');assert.equal(headerEntries({...d,language:'en'})[0].name,'Aditya Computers');assert.equal(headerEntries(d)[0].address,'Gondia')});

test('header and footer name languages are independent and addresses unchanged',()=>{const d={centerName:'ABC',address:'Gondia',language:'en',headerLanguage:'hi',footerLanguage:'mr',translations:{hi:{centerName:'एबीसी',address:'गोंदिया'},mr:{centerName:'ए बी सी'}}};assert.equal(headerEntries(d)[0].name,'एबीसी');assert.equal(footerEntries(d)[0].name,'ए बी सी');assert.equal(headerEntries(d)[0].address,'Gondia')});
