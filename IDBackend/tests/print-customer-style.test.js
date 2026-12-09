import assert from 'node:assert/strict';
import test from 'node:test';
import {normalizeCustomerStyleOverrides,normalizeTemplate,snapshotTemplate,templateHash}
  from '../utils/printTemplate.js';

const raw=()=>({width:100,height:60,enabled:true,pages:[{color:'#ffffff',background:'',fields:[
  {id:'f_title',label:'Title',x:5,y:5,w:80,h:12,fontSize:6,align:'center',font:'sans',color:'#222222',
    maxLength:30,defaultValue:'Sample',required:true},
]}]});
const byField=(doc)=>doc.pages[0].fields[0];

test('staff policy preserves admin layout and normalizes only explicitly opted-in customer choices',()=>{
  const doc=raw();
  byField(doc).customerStyle={colors:['#FF00AA','#050505'],allowBold:true,allowItalic:true};
  const template=normalizeTemplate(doc);
  assert.deepEqual(byField(template).customerStyle,{colors:['#ff00aa','#050505'],allowBold:true,allowItalic:true});
  assert.equal(byField(template).font,'sans');
  assert.equal(byField(template).x,5);
  assert.notEqual(templateHash(template),templateHash({...template,pages:normalizeTemplate(raw()).pages}));
  for(const bad of [{font:'serif'},{allowItalic:false},{colors:['red']},
    {colors:['#ff00aa','#FF00AA']},{colors:Array(9).fill('#000000')}]){
    byField(doc).customerStyle=bad;
    assert.throws(()=>normalizeTemplate(doc));
  }
});
test('placement, media, fonts and unsupported colour combinations are rejected server-side',()=>{
  const doc=raw();
  byField(doc).customerStyle={colors:['#ff00aa'],allowBold:true};
  const template=normalizeTemplate(doc), input={version:template.version,values:{f_title:'Valid'}};
  for(const style of [{f_title:{x:12}},{f_title:{font:'console'}},{f_title:{assetId:'image'}},
    {f_title:{color:'#000000'}},{f_title:{italic:true}},{f_title:{bold:'true'}},
    {f_other:{bold:true}},{f_title:{color:'url(https://example.invalid)'}},{f_title:{}}]
  ){assert.throws(()=>snapshotTemplate(template,{...input,styles:style}));}
  assert.throws(()=>snapshotTemplate(template,{...input,width:500}));
  assert.throws(()=>snapshotTemplate(template,{...input,pages:[{background:'https://example.invalid'}]}));
});
test('snapshot retains selected approved styles with the editable text but no customer layout influence',()=>{
  const doc=raw();
  byField(doc).customerStyle={colors:['#ff00aa'],allowBold:true,allowItalic:true};
  const template=normalizeTemplate(doc);
  const styles={f_title:{color:'#FF00AA',bold:true,italic:false}};
  const snapshot=snapshotTemplate(template,{version:template.version,values:{f_title:'Client edit'},styles});
  assert.deepEqual(snapshot.styles,{f_title:{color:'#ff00aa',bold:true,italic:false}});
  assert.equal(snapshot.values.f_title,'Client edit');
  assert.equal(snapshot.templateSha256,templateHash(template));
  assert.equal(byField(snapshot.template).fontSize,6);
  styles.f_title.bold=false;byField(template).color='#000000';
  assert.equal(snapshot.styles.f_title.bold,true);
  assert.equal(byField(snapshot.template).color,'#222222');
});
test('legacy unstyled fields remain text-only without altering the snapshot contract',()=>{
  const template=normalizeTemplate(raw()), input={version:template.version,values:{f_title:'Text'}};
  assert.equal(Object.hasOwn(byField(template),'customerStyle'),false);
  assert.equal(Object.hasOwn(snapshotTemplate(template,input),'styles'),false);
  assert.throws(()=>snapshotTemplate(template,{...input,styles:{f_title:{color:'#222222'}}}));
  assert.deepEqual(normalizeCustomerStyleOverrides({f_z:{italic:false},f_a:{color:'#FF0000'}}),
    {f_a:{color:'#ff0000'},f_z:{italic:false}});
});
