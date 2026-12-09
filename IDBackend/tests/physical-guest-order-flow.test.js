import assert from 'node:assert/strict';
import test from 'node:test';
import {issueQuoteSession,prepareBrowserQuote,sanitizeQuotePersonalisation,
  saveOrReplayBrowserQuote,verifyQuoteSession} from '../utils/browserQuote.js';
import {normalizeTemplate,snapshotTemplate} from '../utils/printTemplate.js';
import {orderForWorkspace} from '../utils/workspaceAccess.js';
import {designStyles} from '../../IDFrontend/src/components/print/customerTextStyle.mjs';
import {loadDesignDraft,loadDesignStyles} from '../../IDFrontend/src/components/print/designDraft.mjs';
import {orderQuoteWhatsApp} from '../../IDFrontend/src/components/print/quoteHandoff.mjs';
import {pageSvg} from '../../IDFrontend/src/components/print/templateRender.mjs';
import {sheetSvg} from '../../IDFrontend/src/components/print/sheetRender.mjs';
import {hasLivePrintEditor} from '../../IDFrontend/src/pages/livePrintEditor.mjs';

const publicId='abcdef0123456789abcdef01',orderRef='abcdef0123456789abcdef02';
const raw=()=>({width:150,height:100,enabled:true,pages:[{color:'#ffffff',fields:[
  {id:'f_title',label:'Names',x:5,y:10,w:140,h:15,fontSize:7,align:'center',font:'serif',
    color:'#222222',maxLength:80,defaultValue:'',required:true},
]}]});

test('isolated physical path: opted-in live edits survive review, one quote, staff lookup snapshot and print',async()=>{
  const authored=raw();
  authored.pages[0].fields[0].customerStyle={colors:['#880044'],allowBold:true,allowItalic:true};
  const template=normalizeTemplate(authored);
  assert.equal(hasLivePrintEditor(template),true);
  const field='f_title';
  const values={[field]:'Fixture editable text <family>'};
  const styles=designStyles(template,{[field]:{color:'#880044',bold:true,italic:true}});
  const review={version:template.version,values,styles};
  assert.deepEqual(loadDesignDraft(publicId,template,review),values);
  assert.deepEqual(loadDesignStyles(publicId,template,review),styles);

  const input=sanitizeQuotePersonalisation(review);
  const session=issueQuoteSession('flow-fixture',1800000000);
  const browser=verifyQuoteSession(session.cookie,'flow-fixture',1800000000);
  const attempt=prepareBrowserQuote(browser,{scope:session.scope,requestId:'aaaaaaaa-aaaa-4aaa-9aaa-aaaaaaaaaaaa'},
    'flow-fixture',{productId:publicId,quantity:40,personalisation:input});
  const snapshots=new Map();
  let writes=0;
  const lookup=async key=>snapshots.get(key);
  const create=async()=>{
    const printDesign=snapshotTemplate(template,input);
    const order={_id:orderRef,listing:publicId,quantity:40,status:'pending_quote',
      customer:{phone:'9876543210'},printDesign,originalPrintDesign:structuredClone(printDesign),
      browserQuoteRequestKey:attempt.key,browserQuoteFingerprint:attempt.fingerprint,
      trackingTokenHash:'must not appear',originalQuoteCustomization:{artworkNotes:'must not appear'}};
    snapshots.set(attempt.key,order);writes++;return order;
  };
  const first=await saveOrReplayBrowserQuote({attempt,lookup,create});
  const repeated=await saveOrReplayBrowserQuote({attempt,lookup,create});
  assert.equal(first.created,true);assert.equal(repeated.created,false);assert.equal(writes,1);
  assert.equal(first.order._id,repeated.order._id);assert.equal(first.order.status,'pending_quote');

  const whatsapp=new URL(orderQuoteWhatsApp({reference:orderRef,productId:publicId,quantity:40})).searchParams.get('text');
  assert.match(whatsapp,new RegExp(orderRef));
  assert.doesNotMatch(whatsapp,/Fixture editable|family|9876543210/);
  assert.ok(!whatsapp.includes(attempt.trackingToken));
  const staffView=orderForWorkspace(first.order,{role:'manager'});
  assert.equal(staffView._id,orderRef);
  for(const key of ['browserQuoteFingerprint','browserQuoteRequestKey','trackingTokenHash',
    'originalPrintDesign','originalQuoteCustomization'])assert.equal(key in staffView,false);
  const saved=staffView.printDesign;
  assert.deepEqual(saved.styles,styles);
  for(const svg of [
    pageSvg(template,template.pages[0],values,false,'live',styles),
    pageSvg(saved.template,saved.template.pages[0],saved.values,true,'print',saved.styles),
    sheetSvg(saved,{w:300,h:210,iw:150,ih:100,rotate:false,crop:false},{page:0,slots:[{x:0,y:0}]},'batch',true),
  ]){
    assert.match(svg,/fill="#880044"/);assert.match(svg,/font-weight="bold"/);assert.match(svg,/font-style="italic"/);
    assert.match(svg,/Fixture editable text &lt;family&gt;/);assert.doesNotMatch(svg,/<family>/);
  }
  assert.equal(saved.template.width,150);assert.equal(saved.template.height,100);
  const stylesOnly={...input,styles:{[field]:{...styles[field],bold:false}}};
  const newProof=snapshotTemplate(template,stylesOnly);
  assert.deepEqual(newProof.values,saved.values);
  assert.notDeepEqual(newProof.styles,saved.styles);
  assert.deepEqual(first.order.originalPrintDesign.styles,styles);
});

test('unsupported editing and legacy paths fail closed without changing a text-only field contract',()=>{
  const template=normalizeTemplate(raw());
  const input={version:template.version,values:{f_title:'Legacy text'}};
  const legacy=snapshotTemplate(template,input);
  assert.equal('styles' in legacy,false);
  assert.deepEqual(loadDesignStyles(publicId,template,{...input,styles:{f_title:{bold:true}}}),{});
  assert.throws(()=>snapshotTemplate(template,{...input,styles:{f_title:{bold:true}}}));
  assert.throws(()=>snapshotTemplate(template,{...input,styles:{f_title:{fontSize:100}}}));
  assert.throws(()=>snapshotTemplate(template,{...input,width:100}));
  assert.throws(()=>snapshotTemplate(template,{...input,values:{f_unknown:'unapproved'}}));
  for(const notEditable of [undefined,{...template,enabled:false},
    {...template,pages:[{fields:[]}]},{...template,pages:[{fields:[{id:'f_a'}]}]},
    {...template,pages:[{fields:[template.pages[0].fields[0],template.pages[0].fields[0]]}]}]){
    assert.equal(hasLivePrintEditor(notEditable),false);
  }
});
