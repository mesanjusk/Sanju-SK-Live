import test from 'node:test';import assert from 'node:assert/strict';import {pageSvg} from './templateRender.mjs';
const t={width:150,height:100},p={color:'#fff',background:'https://example.com/no.png',fields:[{id:'f_a',x:5,y:5,w:100,h:20,fontSize:5,color:'#222222',align:'center',font:'sans'}]};
test('physical output preserves exact dimensions and escapes hostile text',()=>{const svg=pageSvg(t,p,{f_a:'field- <script>alert(1)</script>'},true,'p1');assert.ok(svg.includes('width="150mm" height="100mm"'));assert.ok(svg.includes('id="p1-field-0"'));assert.ok(svg.includes('url(#p1-field-0)'));assert.ok(svg.includes('field- &lt;script&gt;'));assert.ok(!svg.includes('<script>'));assert.ok(!svg.includes('example.com'));});

test('draft values accept only fields in the current template and enforce field limits', async () => {
  const { designValues, loadDesignDraft } = await import('./designDraft.mjs');
  const t = { version: 'v1', pages: [{ fields: [{ id: 'f_name', defaultValue: 'Guest', maxLength: 5 }] }] };
  assert.deepEqual(designValues(t, { f_name: 'abcdef', unknown: 'ignore' }), { f_name: 'abcde' });
  assert.deepEqual(designValues(t, { f_name: 'invalid\ntext' }), { f_name: 'Guest' });
  assert.deepEqual(loadDesignDraft('product', t, { version: 'v0', values: { f_name: 'Old' } }), { f_name: 'Guest' });
  assert.deepEqual(loadDesignDraft('product', t, { version: 'v1', values: { f_name: 'New' } }), { f_name: 'New' });
});
