import {randomBytes,createHash} from 'node:crypto';

export const WORKFLOW_STAGES=[
  'new_order','design_in_progress','awaiting_approval','ready_for_print',
  'in_print','post_print','ready','delivered','on_hold','cancelled'
];
const allowed={
  new_order:['design_in_progress','on_hold','cancelled'],
  design_in_progress:['awaiting_approval','on_hold','cancelled'],
  awaiting_approval:['design_in_progress','ready_for_print','on_hold','cancelled'],
  ready_for_print:['in_print','on_hold','cancelled'],
  in_print:['post_print','on_hold'],
  post_print:['ready','on_hold'],
  ready:['delivered','on_hold'],
  delivered:[],on_hold:['design_in_progress','awaiting_approval','ready_for_print','cancelled'],
  cancelled:[]
};
export function requiresCurrentPrintApproval(nextStage){
  return nextStage==='ready_for_print'||nextStage==='in_print';
}
// Digital products (Wedding PDF, E-Invite) have no print stages: once the
// proof is approved they go straight to ready for delivery.
const digitalSkips={awaiting_approval:['ready'],ready_for_print:['ready'],on_hold:['ready']};
const printStages=new Set(['in_print','post_print']);
export function canMoveOrder(from,to,artworkStatus,productKind='physical'){
  if(productKind==='digital'){
    if(printStages.has(to))return false;
    if(digitalSkips[from]?.includes(to))return artworkStatus==='approved';
  }
  if(!allowed[from]?.includes(to))return false;
  return to!=='ready_for_print'||artworkStatus==='approved';
}
/** Stages offered in the admin UI for this product kind, in order. */
export function stagesFor(productKind='physical'){
  return productKind==='digital'?WORKFLOW_STAGES.filter(stage=>!printStages.has(stage)):[...WORKFLOW_STAGES];
}
export function makeTrackingToken(){
  const token=randomBytes(32).toString('hex');
  return {token,hash:hashTrackingToken(token)};
}
export function hashTrackingToken(token){
  return createHash('sha256').update(String(token)).digest('hex');
}
export function cleanInput(value,max=300){
  return String(value??'').trim().slice(0,max);
}
export function cleanCustomer(customer={},requireAddress=false){
  const name=cleanInput(customer.name,80),phone=cleanInput(customer.phone,20),
    address=cleanInput(customer.address,500);
  if(name.length<2||!(/^[6-9][0-9]{9}$/.test(phone))||(requireAddress && address.length<10)){
    throw new Error('Enter a name, valid 10-digit mobile number'+
      (requireAddress?' and full delivery address.':'.'));
  }
  return {name,phone,address,instructions:cleanInput(customer.instructions,500)};
}
export function cleanCustomization(custom={}){
  return {
    size:cleanInput(custom.size,80),material:cleanInput(custom.material,80),
    deadline:cleanInput(custom.deadline,50),artworkNotes:cleanInput(custom.artworkNotes,500)
  };
}
export function canEditOrderDesign(order) {
  return ['new_order','design_in_progress'].includes(order.workflowStatus||'new_order') &&
    ['not_submitted','revision_requested'].includes(order.artworkStatus||'not_submitted');
}
// Revision zero identifies a proof that was issued before revision tracking.
export function orderProofRevision(order){
  return order.proofRevision??0;
}
const proofHistoryEvents=new Set([
  'artwork_approved','artwork_changes_requested','artwork_proof_sent','template_proof_sent',
]);
export function hasCurrentApprovedProof(order){
  if(order.artworkStatus!=='approved')return false;
  const revision=orderProofRevision(order);
  // Preserve approvals issued before we could audit proof revisions.
  if(revision===0)return true;
  if(!Number.isSafeInteger(revision)||revision<1)return false;
  const history=order.history??[];
  for(let i=history.length-1;i>=0;i--){
    const entry=history[i];
    if(proofHistoryEvents.has(entry?.event))
      return entry.event==='artwork_approved'&&entry.proofRevision===revision;
  }
  return false;
}
export function orderCanPrintArtwork(order){
  return ['ready_for_print','in_print','post_print','ready','delivered'].includes(order.workflowStatus) &&
    hasCurrentApprovedProof(order);
}
export function revokeProofForDesign(order,nextStage){
  if(nextStage!=='design_in_progress'||!['awaiting_approval','approved'].includes(order.artworkStatus))
    return false;
  order.artworkStatus='revision_requested';
  return true;
}
export function canSubmitOrderProof(order) {
  const stage=order.workflowStatus||'new_order';
  return ['new_order','design_in_progress','awaiting_approval'].includes(stage);
}
export function canDecideOrderProof(order) {
  return order.workflowStatus==='awaiting_approval' &&
    order.artworkStatus==='awaiting_approval' &&
    Number.isSafeInteger(orderProofRevision(order)) && orderProofRevision(order)>=0 &&
    Boolean(order.approvalSource==='template'?order.printDesign:order.artworkPreviewUrl);
}
export function setOrderProof(order,source,url=''){
  if(!canSubmitOrderProof(order))return false;
  if(source==='template'?!order.printDesign:source!=='image'||!url)return false;
  const revision=orderProofRevision(order)+1;
  if(!Number.isSafeInteger(revision)||revision<1)return false;
  order.proofRevision=revision;
  order.approvalSource=source;
  order.artworkPreviewUrl=source==='image'?url:'';
  order.artworkStatus='awaiting_approval';
  order.workflowStatus='awaiting_approval';
  return true;
}
export function decideOrderProof(order,revision,decision){
  if(!canDecideOrderProof(order)||revision!==orderProofRevision(order)||
     !['approve','request_changes'].includes(decision))return false;
  order.artworkStatus=decision==='approve'?'approved':'revision_requested';
  if(decision==='request_changes')order.workflowStatus='design_in_progress';
  return true;
}
export function publicOrderStatus(order){
  const canEditDesign=canEditOrderDesign(order);
  const canDecideArtwork=canDecideOrderProof(order);
  return {
    reference:String(order._id),title:order.title,quantity:order.quantity,
    workflowStatus:order.workflowStatus||'new_order',artworkStatus:order.artworkStatus||'not_submitted',
    paymentStatus:order.status,updatedAt:order.updatedAt,
    estimatedTotalPaise:order.amountPaise,deliveryStatus:order.deliveryStatus||'not_dispatched',
    trackingNumber:order.trackingNumber||'',artworkPreviewUrl:order.artworkPreviewUrl||'',
    canEditDesign,canDecideArtwork,
    ...(canDecideArtwork?{proofRevision:orderProofRevision(order)}:{}),
    ...(canEditDesign?{ customization:cleanCustomization(order.customization),
      editablePrintDesign:order.printDesign }:{}),
    ...(order.approvalSource==='template'&&order.printDesign?{printDesign:order.printDesign}:{}),
    history:(order.history||[]).filter(x=>x.public).map(x=>({
      event:x.event,note:x.note,createdAt:x.createdAt
    }))
  };
}
