import test from 'node:test';
import assert from 'node:assert/strict';
import {canMoveOrder,cleanCustomer,cleanCustomization,makeTrackingToken,
  decideOrderProof,hashTrackingToken,hasCurrentApprovedProof,orderCanPrintArtwork,
  publicOrderStatus,requiresCurrentPrintApproval,revokeProofForDesign,setOrderProof} from '../utils/orderLifecycle.js';

test('artwork approval required before ready-for-print',()=>{
  assert.equal(canMoveOrder('new_order','ready_for_print','approved'),false);
  assert.equal(canMoveOrder('awaiting_approval','ready_for_print','awaiting_approval'),false);
  assert.equal(canMoveOrder('awaiting_approval','ready_for_print','approved'),true);
  assert.equal(canMoveOrder('ready','delivered','approved'),true);
  assert.equal(canMoveOrder('delivered','design_in_progress','approved'),false);
});
test('tracking token is unpredictable and only hash is persisted',()=>{
  const a=makeTrackingToken(),b=makeTrackingToken();
  assert.match(a.token,/^[0-9a-f]{64}$/);
  assert.notEqual(a.token,b.token);
  assert.notEqual(a.token,a.hash);
  assert.equal(hashTrackingToken(a.token),a.hash);
});
test('customer validation and customization limits',()=>{
  assert.throws(()=>cleanCustomer({name:'A',phone:'123'},false),/valid 10-digit/);
  assert.throws(()=>cleanCustomer({name:'Test',phone:'9876543210'},true),/address/);
  const person=cleanCustomer({name:' Customer ',phone:'9876543210',address:''},false);
  assert.equal(person.name,'Customer');
  assert.equal(cleanCustomization({size:'A4',artworkNotes:'x'.repeat(800)}).artworkNotes.length,500);
});
test('guest tracking response excludes customer PII, staff notes and tracking hash',()=>{
  const result=publicOrderStatus({
    _id:'1',title:'Wedding Cards',quantity:100,status:'pending_quote',
    workflowStatus:'design_in_progress',artworkStatus:'not_submitted',
    customer:{phone:'9876543210',name:'Private'},trackingTokenHash:'secret',
    adminNotes:'Private',history:[
      {event:'created',note:'Received',public:true,createdAt:new Date()},
      {event:'private',note:'Bank ref',public:false,createdAt:new Date()}
    ]
  });
  assert.equal(result.history.length,1);
  assert.equal('customer' in result,false);
  assert.equal('trackingTokenHash' in result,false);
  assert.equal('adminNotes' in result,false);
});

test('private order edits remain available until artwork is submitted and after corrections are requested',()=>{
  const order={workflowStatus:'design_in_progress',customization:{size:'A4'},
    printDesign:{template:{version:1},values:{name:'Sample'}},trackingTokenHash:'hidden'};
  const editable=publicOrderStatus({...order,artworkStatus:'revision_requested'});
  assert.equal(editable.canEditDesign,true);
  assert.equal(editable.customization.size,'A4');
  assert.equal(editable.editablePrintDesign.values.name,'Sample');
  for(const artworkStatus of ['awaiting_approval','approved']){
    const locked=publicOrderStatus({...order,artworkStatus});
    assert.equal(locked.canEditDesign,false);
    assert.equal('editablePrintDesign' in locked,false);
    assert.equal('customization' in locked,false);
  }
});

test('a replacement image or template invalidates any earlier customer decision',()=>{
  const order={workflowStatus:'design_in_progress',printDesign:{template:{version:1}}};
  assert.equal(setOrderProof(order,'image','https://example.invalid/first.png'),true);
  const first=publicOrderStatus(order);
  assert.equal(first.canDecideArtwork,true);
  assert.equal(first.proofRevision,1);
  assert.equal(setOrderProof(order,'template'),true);
  assert.equal(publicOrderStatus(order).proofRevision,2);
  assert.equal(decideOrderProof(order,first.proofRevision,'approve'),false);
  assert.equal(decideOrderProof(order,'2','approve'),false);
  assert.equal(decideOrderProof(order,undefined,'approve'),false);
  assert.equal(order.artworkStatus,'awaiting_approval');
  assert.equal(decideOrderProof(order,2,'approve'),true);
  assert.equal(decideOrderProof(order,2,'request_changes'),false);
  assert.equal(canMoveOrder(order.workflowStatus,'ready_for_print',order.artworkStatus),true);
});
test('held, cancelled and production orders cannot be reopened by proof submission or a late customer decision',()=>{
  for(const stage of ['on_hold','cancelled','ready_for_print','in_print','post_print','ready','delivered']){
    const order={workflowStatus:stage,artworkStatus:'awaiting_approval',approvalSource:'image',
      artworkPreviewUrl:'https://example.invalid/proof.png',printDesign:{},proofRevision:7};
    assert.equal(publicOrderStatus(order).canDecideArtwork,false);
    assert.equal('proofRevision' in publicOrderStatus(order),false);
    assert.equal(decideOrderProof(order,7,'request_changes'),false);
    assert.equal(setOrderProof(order,'image','https://example.invalid/replacement.png'),false);
    assert.equal(setOrderProof(order,'template'),false);
    assert.equal(order.workflowStatus,stage);
    assert.equal(order.proofRevision,7);
  }
});
test('historical pending proofs are still actionable at revision zero',()=>{
  const order={workflowStatus:'awaiting_approval',artworkStatus:'awaiting_approval',
    artworkPreviewUrl:'https://example.invalid/legacy.png'};
  assert.equal(publicOrderStatus(order).proofRevision,0);
  assert.equal(decideOrderProof(order,0,'request_changes'),true);
  assert.equal(order.workflowStatus,'design_in_progress');
  assert.equal(order.artworkStatus,'revision_requested');
  assert.equal(setOrderProof(order,'image','https://example.invalid/revised.png'),true);
  assert.equal(order.proofRevision,1);
  assert.equal(decideOrderProof(order,0,'approve'),false);
});
test('both release and print-start require approval evidence for the latest tracked proof',()=>{
  assert.equal(requiresCurrentPrintApproval('ready_for_print'),true);
  assert.equal(requiresCurrentPrintApproval('in_print'),true);
  for(const stage of ['post_print','ready','delivered','on_hold','cancelled'])
    assert.equal(requiresCurrentPrintApproval(stage),false);
  const legacy={workflowStatus:'ready_for_print',artworkStatus:'approved'};
  assert.equal(hasCurrentApprovedProof(legacy),true);
  assert.equal(orderCanPrintArtwork(legacy),true);
  const current={...legacy,proofRevision:2,history:[{event:'artwork_approved',proofRevision:1},
    {event:'artwork_proof_sent',proofRevision:2}]};
  assert.equal(hasCurrentApprovedProof(current),false);
  assert.equal(orderCanPrintArtwork(current),false);
  assert.equal(hasCurrentApprovedProof({...current,history:[]}),false);
  assert.equal(hasCurrentApprovedProof({...current,history:[...current.history,
    {event:'artwork_approved'}]}),false);
  current.history.push({event:'artwork_approved',proofRevision:2},{event:'task_planning_changed'});
  assert.equal(hasCurrentApprovedProof(current),true);
  assert.equal(orderCanPrintArtwork(current),true);
  for(const stage of ['on_hold','cancelled','awaiting_approval','design_in_progress']){
    assert.equal(orderCanPrintArtwork({...current,workflowStatus:stage}),false);
  }
});

test('reopening design revokes the previously approved proof without deleting historical evidence',()=>{
  const order={workflowStatus:'awaiting_approval',artworkStatus:'approved',proofRevision:1,
    history:[{event:'artwork_approved',proofRevision:1}],printDesign:{template:{}}};
  assert.equal(revokeProofForDesign(order,'on_hold'),false);
  assert.equal(revokeProofForDesign(order,'design_in_progress'),true);
  order.workflowStatus='design_in_progress';
  assert.equal(order.artworkStatus,'revision_requested');
  assert.equal(order.history[0].proofRevision,1);
  assert.equal(hasCurrentApprovedProof(order),false);
  assert.equal(setOrderProof(order,'template'),true);
  assert.equal(order.proofRevision,2);
  assert.equal(decideOrderProof(order,1,'approve'),false);
  assert.equal(decideOrderProof(order,2,'approve'),true);
  order.history.push({event:'artwork_approved',proofRevision:2});
  assert.equal(hasCurrentApprovedProof(order),true);
});
