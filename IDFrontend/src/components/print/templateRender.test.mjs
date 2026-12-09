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

import { inspectPrintBackground } from './printPreflight.mjs';
import { printDesign } from './templateRender.mjs';

const source = 'https://res.cloudinary.com/sk/image/upload/v42/catalogue/original.png';

test('preflight measures native delivery pixels at the actual physical placement', () => {
  const check = inspectPrintBackground({ widthMm: 254, heightMm: 127, url: source, widthPx: 3000, heightPx: 1500 });
  assert.deepEqual({ kind: check.kind, dpi: check.dpi, inset: check.inset }, { kind: 'measured', dpi: 300, inset: false });
  const inset = inspectPrintBackground({ widthMm: 254, heightMm: 127, url: source, widthPx: 1000, heightPx: 1000 });
  // Square artwork occupies 5x5 inches, not the full 10-inch width.
  assert.deepEqual({ kind: inset.kind, dpi: inset.dpi, inset: inset.inset }, { kind: 'warning', dpi: 200, inset: true });
  assert.match(inset.detail, /does not fill the trim box/);
});

test('preflight never treats transformed or unversioned pixel counts as original quality', () => {
  for (const url of [source.replace('/v42/', '/c_scale,w_6000/v42/'), source.replace('/v42/', '/'), source.replace('.png', '.svg')]) {
    const check = inspectPrintBackground({ widthMm: 254, heightMm: 127, url, widthPx: 6000, heightPx: 3000 });
    assert.equal(check.dpi, null);
    assert.equal(check.kind, 'warning');
    assert.match(check.detail, /Source DPI unverified/);
  }
  assert.equal(inspectPrintBackground({ widthMm: 254, heightMm: 127, url: source }).kind, 'blocked');
  assert.equal(inspectPrintBackground({ widthMm: 0, heightMm: 127, url: source }).kind, 'blocked');
});

function previewWindow(t, dimensions) {
  const nodes = {
    print: { disabled: true },
    status: {},
    'background-checks': { rows: [], append(row) { this.rows.push(row); } },
  };
  const loaded = [], classes = [];
  const doc = {
    open() {}, close() {}, fonts: { ready: Promise.resolve() },
    body: { classList: { add: name => classes.push(name) } },
    write(content) { this.html = content; },
    getElementById: id => nodes[id],
    createElement: () => ({}),
  };
  const print = t.mock.fn();
  const restoreWindow = globalThis.window;
  globalThis.window = { open: () => ({
    print, document: doc,
    Image: class {
      set src(url) {
        loaded.push(url);
        queueMicrotask(() => {
          const size = dimensions[url];
          if (!size) return this.onerror();
          [this.naturalWidth, this.naturalHeight] = size;
          this.onload();
        });
      }
    },
  }) };
  t.after(() => { if (restoreWindow === undefined) delete globalThis.window; else globalThis.window = restoreWindow; });
  return { doc, nodes, loaded, classes, print };
}

test('staff print popup checks repeated artwork once and preserves page order and trim', async t => {
  const { doc, nodes, loaded, classes, print } = previewWindow(t, { [source]: [1000, 500] });
  assert.equal(printDesign({ template: { width: 254, height: 127, pages: [0,1].map(() => ({ ...p, background: source })) } }), true);
  assert.equal(nodes.print.disabled, true);
  await new Promise(setImmediate);
  assert.deepEqual(loaded, [source]);
  assert.deepEqual(classes, ['print-ready']);
  assert.equal(nodes.print.disabled, false);
  assert.match(nodes['background-checks'].rows[0].textContent, /^Page 1.*100 effective DPI/);
  assert.match(nodes['background-checks'].rows[1].textContent, /^Page 2/);
  assert.match(doc.html, /size:254mm 127mm/);
  assert.match(doc.html, /adds no bleed, crop marks or imposition/);
  nodes.print.onclick();
  assert.equal(print.mock.callCount(), 1);
});

test('staff print popup blocks missing sources and never fetches an unsafe URL', async t => {
  const { doc, nodes, loaded, classes } = previewWindow(t, {});
  assert.equal(printDesign({ template: { width: 254, height: 127, pages: [p, { ...p, background: source }] } }), true);
  await new Promise(setImmediate);
  assert.deepEqual(loaded, [source]);
  assert.deepEqual(classes, []);
  assert.equal(nodes.print.disabled, true);
  assert.match(nodes.status.textContent, /Printing blocked/);
  assert.match(doc.html, /body:not\(\.print-ready\) section\{display:none\}/);
  assert.doesNotMatch(doc.html, /example.com/);
});

import {defaults,planSides,sheetGeometry} from './sheetGeometry.mjs';
import {printSheetBatch} from './sheetRender.mjs';

test('imposition popup preflights artwork at trim, preserves paper size, and explains no generated bleed', async t => {
 const {doc,nodes,loaded,print}=previewWindow(t,{[source]:[3000,1500]});
 const layout={width:254,height:127,pages:[{...p,background:source},{...p,background:source}]};
 const geo=sheetGeometry(layout,{...defaults,cols:1,rows:2,duplex:true,copies:2,markClearance:3,gapY:9});
 assert.equal(printSheetBatch({template:layout},geo,planSides(layout,geo),'A1B2C3D4E5'),true);
 await new Promise(setImmediate);
 assert.deepEqual(loaded,[source]);
 assert.equal(nodes.print.disabled,false);
 assert.match(nodes['background-checks'].rows[0].textContent,/300 effective DPI/);
 assert.match(doc.html,/size:457.2mm 304.8mm/);
 assert.match(doc.html,/<title>SK sheet imposition - A1B2C3D4E5<\/title>/);
 assert.match(doc.html,/blank stock, not bleed/);
 assert.match(doc.html,/long-edge duplex flip/);
 nodes.print.onclick();
 assert.equal(print.mock.callCount(),1);
});
