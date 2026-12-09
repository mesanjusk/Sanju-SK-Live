import {createHash,createHmac} from 'node:crypto';

const SOURCE='sanjusk.in';
const acceptedEvents=new Set(['order.enquiry.created','order.payment.started',
  'order.payment.verified','order.updated','order.artwork.decision',
  'order.refund.processed','order.resync']);
const internalTaskEvents=new Set(['task_assignment_changed','task_planning_changed']);
const adaptEvent=event=>event==='order.design.updated'?'order.updated':event;
const safeTransportCode=code=>['ECONNABORTED','ETIMEDOUT','ECONNRESET',
  'ECONNREFUSED','ENOTFOUND','EAI_AGAIN','ERR_NETWORK'].includes(code)?code:'transport_error';

function timestamp(value){
  if(value==null||value==='')return null;
  const date=new Date(value);
  return Number.isFinite(date.valueOf())?date.toISOString():null;
}

function sourceMutationTime(order,event,reference){
  // MIS status bookkeeping also updates updatedAt. A manual resync must not
  // make an unchanged, older order snapshot appear newer at the receiver.
  // Refund sender's first persisted write is a refund-array update, before
  // the audit history row is appended, so use that write's timestamp.
  if(event==='order.refund.processed'&&timestamp(order.updatedAt))return timestamp(order.updatedAt);
  for(let i=(order.history?.length??0)-1;i>=0;i--){
    const entry=order.history[i];
    if(internalTaskEvents.has(entry?.event))continue;
    const at=timestamp(entry?.createdAt);
    if(at)return at;
  }
  // Older orders may have no recorded business event. updatedAt is mutable
  // even on task-only or sync-status writes, so use an immutable fallback.
  return timestamp(order.createdAt)??new Date(parseInt(reference.slice(0,8),16)*1000).toISOString();
}

function snapshotForReceiver(order,reference){
  // Fixed key ordering gives equivalent Mongoose documents and plain
  // objects the same key. Never include tracking hashes, proof URLs or notes.
  const customer=order.customer??{},customization=order.customization??{};
  return {reference,title:order.title,quantity:order.quantity,
    customer:{name:customer.name,phone:customer.phone,address:customer.address,
      instructions:customer.instructions},
    customization:{size:customization.size,material:customization.material,
      deadline:customization.deadline,artworkNotes:customization.artworkNotes},
    workflowStatus:order.workflowStatus,status:order.status,artworkStatus:order.artworkStatus,
    amountPaise:order.amountPaise,paidAt:order.paidAt||null};
}

export function createOrderSyncAdapter({post,env=process.env,warn=(...args)=>console.warn(...args)}){
  return async function syncCommerceOrder(order,event){
    const url=env.MIS_ORDER_WEBHOOK_URL,secret=env.MIS_ORDER_WEBHOOK_SECRET;
    if(!url||!secret)return {configured:false,sent:false};
    let target;
    try{target=new URL(url);}catch{return {configured:false,sent:false};}
    if(target.protocol!=='https:'||target.username||target.password||target.hash)
      return {configured:false,sent:false};
    const reference=String(order?._id??'').toLowerCase(),receiverEvent=adaptEvent(event);
    if(!/^[a-f0-9]{24}$/.test(reference)||!acceptedEvents.has(receiverEvent)){
      warn('MIS order sync skipped: invalid reference or unsupported event');
      return {configured:true,sent:false};
    }

    const occurredAt=sourceMutationTime(order,event,reference);
    const snapshot=snapshotForReceiver(order,reference);
    const payload=JSON.stringify({event:receiverEvent,source:SOURCE,occurredAt,order:snapshot});
    const signature=createHmac('sha256',secret).update(payload).digest('hex');
    // The receiver's unique externalOrderRef is the record key. This
    // supplementary header is stable across retries and resync of the same
    // snapshot, but changes when order content or mutation time changes.
    const idempotencyKey=createHash('sha256').update(
      JSON.stringify({source:SOURCE,occurredAt,order:snapshot})
    ).digest('hex');
    try{
      const result=await post(target.toString(),payload,{
        headers:{'Content-Type':'application/json','X-SK-Signature':signature,
          'X-SK-Event':receiverEvent,'X-SK-Order-ID':reference,'Idempotency-Key':idempotencyKey},
        timeout:4500,maxRedirects:0,maxBodyLength:15000
      });
      const sent=result?.status>=200&&result.status<300&&result.data?.accepted===true;
      if(!sent)warn('MIS order sync did not acknowledge the snapshot');
      return {configured:true,sent};
    }catch(error){
      const status=error?.response?.status;
      // Axios errors may contain the configured URL or request details.
      warn('MIS order sync failed',Number.isInteger(status)?status:safeTransportCode(error?.code));
      return {configured:true,sent:false};
    }
  };
}
