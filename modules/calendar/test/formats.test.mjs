import test from 'node:test';import assert from 'node:assert/strict';import {artworkId,availableFormats,artworkReady,sideLabels,sampleMonths} from '../lib/formats.mjs';import {defaultPrint,printGeometry,duplexPlan} from '../lib/print.mjs';
const all=[{type:'table',format:'3'},{type:'table',format:'6'},{type:'wall',format:'3'},{type:'wall',format:'6'}];
test('all four choices visible without any artwork by default',()=>assert.deepEqual(availableFormats(),all));
test('global and centre hides apply independently',()=>{assert.deepEqual(availableFormats({'table-3':false},{'wall-6':true}),[all[1],all[2]]);assert.deepEqual(availableFormats(Object.fromEntries(['table-3','table-6','wall-3','wall-6'].map(k=>[k,false]))),[])});
test('artwork readiness still requires every approved side',()=>{const docs=sideLabels('3').map((_,i)=>({_id:artworkId('default',String(i),'table','3'),approved:true}));assert.equal(artworkReady(docs,'a','table','3'),true);docs[0].approved=false;assert.equal(artworkReady(docs,'a','table','3'),false);assert.deepEqual(availableFormats(),all);assert.equal(artworkReady(docs,'a','table','6'),false)});
test('sample three page months follow duplex pairing',()=>{assert.deepEqual(sampleMonths('3',0),[0,1]);assert.deepEqual(sampleMonths('3',1),[10,11]);assert.deepEqual(sampleMonths('6',0),[0])});
test('3-page duplex uses six sides and correct mirrored pairs',()=>{const g=printGeometry({...defaultPrint,paper:'12x18'});const runs=[{key:'a',id:'a',name:'A',school:'A',details:{}},{key:'b',id:'b',name:'B',school:'B',details:{}}];const p=duplexPlan(runs,g,{format:'3'});assert.equal(p.months,12);assert.equal(p.sheets.length,2);assert.equal(p.blankLeaves,2);assert.deepEqual(p.sheets[0].front.map(i=>i.month),[0,2,4,0]);assert.deepEqual(p.sheets[0].back.map(i=>i.month),[3,1,1,5]);});

test('centre links preserve signed tokens only from approved calendar origins', async () => {
  const { parseCentreLink } = await import('../lib/formats.mjs');
  const token = 'abc123def456abc123def456.0.' + 'a'.repeat(43);
  assert.equal(parseCentreLink('https://sk-calendar.onrender.com/c/' + token), token);
  assert.equal(parseCentreLink('https://www.sanjusk.in/calendar/c/' + token + '?type=wall'), token);
  assert.equal(parseCentreLink('https://www.sanjusk.in.example/c/' + token), null);
  assert.equal(parseCentreLink('https://www.sanjusk.in/c/' + token + '/extra'), null);
});
