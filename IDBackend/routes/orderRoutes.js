import express from 'express';
import axios from 'axios';
import {createHmac} from 'node:crypto';
import mongoose from 'mongoose';
import Listing from '../models/Listing.js';
import Order from '../models/Order.js';
import Users from '../models/User.js';
import {snapshotTemplate} from '../utils/printTemplate.js';
import {BrowserQuoteConflict,hasUniqueQuoteRequestIndex,issueQuoteSession,prepareBrowserQuote,
  quoteCookie,quoteSameOrigin,quoteSessionLifetime,readQuoteCookie,sanitizeQuotePersonalisation,
  saveOrReplayBrowserQuote,verifyQuoteSession} from '../utils/browserQuote.js';
import {isPaymentSignatureValid,secureEqualHex} from '../utils/commerce.js';
import {verifyToken} from '../utils/authMiddleware.js';
import {getPricingPolicy,calculateFinalPricing} from '../utils/orderPricing.js';
import {canEditOrderDesign,canMoveOrder,cleanCustomer,cleanCustomization,cleanInput,
  decideOrderProof,hashTrackingToken,hasCurrentApprovedProof,makeTrackingToken,orderCanPrintArtwork,
  orderProofRevision,publicOrderStatus,requiresCurrentPrintApproval,revokeProofForDesign,setOrderProof} from '../utils/orderLifecycle.js';
import {syncCommerceOrder} from '../utils/orderSync.js';
import {canManageOrders,canPerformOrderAction} from '../utils/workspaceAccess.js';
import {applyOrderTask,canAssignOrderTasks,orderTaskProjection,orderTaskScope,
  taskAccessFor,validateOrderTask} from '../utils/orderTasks.js';
import {canViewCalendarOrderSummary,readCalendarOrderSummary} from '../utils/calendarOrderSummary.js';

const router=express.Router();
const configured=()=>getPricingPolicy().configured;
const enabled=()=>process.env.PAYMENTS_ENABLED==='true' && configured() &&
  Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET &&
    process.env.RAZORPAY_WEBHOOK_SECRET);
const auth=()=>({username:process.env.RAZORPAY_KEY_ID,password:process.env.RAZORPAY_KEY_SECRET});
const validId=id=>mongoose.Types.ObjectId.isValid(id);
const validQuantity=q=>Number.isSafeInteger(Number(q))&&Number(q)>=1&&Number(q)<=100000;
const rate=new Map();
function throttle(req,res,next){
  // Local process limit; use an edge/platform rate limiter before high-volume launch.
  const key=String(req.ip||'unknown');
  const now=Date.now();
  for(const [k,v] of rate)if(v.expires<now)rate.delete(k);
  const entry=rate.get(key)||{count:0,expires:now+60000};
  entry.count++;rate.set(key,entry);
  if(entry.count>15)return res.status(429).json({message:'Too many requests. Try again shortly.'});
  next();
}
function staff(req,res,next){
  verifyToken(req,res,async()=>{
    if(!canManageOrders(req.user))return res.sendStatus(403);
    try{
      const active=await Users.exists({_id:req.user.id,isActive:{$ne:false}})
        .setOptions({strictQuery:false});
      if(!active)return res.sendStatus(403);
    }catch{return res.status(503).json({message:'Order workspace access is temporarily unavailable.'});}
    next();
  });
}
async function notifyMIS(order,event){
  const result=await syncCommerceOrder(order,event);
  const misSync=!result.configured?'not_configured':result.sent?'sent':'failed';
  await Order.updateOne({_id:order._id},{$set:{misSync,
    ...(result.sent?{misSyncedAt:new Date()}:{})}}).catch(()=>{});
}
function history(order,event,note='',who='system',visible=true,proofRevision){
  order.history.push({event,note:cleanInput(note,300),by:who,public:visible,
    ...(proofRevision===undefined?{}:{proofRevision})});
}
const printApprovalConflict='The current artwork proof must be approved before printing. Send a new proof if approval is missing.';
function productionOrderView(order,user){
  return {...orderTaskProjection(order,user),currentProofApproved:hasCurrentApprovedProof(order),
    printArtworkAllowed:orderCanPrintArtwork(order)};
}
const proofConflict='That artwork is no longer awaiting approval or has changed. Check the latest proof and review it again.';
const reqOrder=(productId,quantity)=>validId(productId)&&validQuantity(quantity);

router.get('/config',(_req,res)=>{
  const policy=getPricingPolicy();
  res.set('Cache-Control','no-store');
  res.json({upiEnabled:false,orderingChannel:'whatsapp',pricingConfigured:policy.configured,
    gateway:'razorpay',quoteAvailable:true});
});

// Estimate computed solely by the backend. Never use client-side tax/delivery assumptions.
router.get('/estimate',throttle,async(req,res)=>{
  const {productId,quantity}=req.query;
  if(!reqOrder(productId,quantity))return res.status(400).json({message:'Invalid product or quantity.'});
  try{
    const product=await Listing.findById(productId).lean();
    if(!product)return res.sendStatus(404);
    const quote=calculateFinalPricing(product,Number(quantity));
    res.set('Cache-Control','no-store');
    res.json({productId:String(product._id),quantity:quote.quantity,
      unitPrice:quote.unitPrice,basePaise:quote.basePaise,
      taxPaise:quote.taxPaise,deliveryPaise:quote.deliveryPaise,
      totalPaise:quote.finalAmountPaise,taxIncluded:quote.taxIncluded??null,
      needsQuote:quote.needsQuote});
  }catch(e){res.status(422).json({message:cleanInput(e.message,120)});}
});

const quoteOriginAllowed=req=>quoteSameOrigin(req.get('origin'),process.env.PUBLIC_ORIGIN);
const getQuoteSession=req=>verifyQuoteSession(readQuoteCookie(req.get('cookie')),process.env.JWT_SECRET);

async function browserQuoteIndexReady(){
  try{
    const indexes=await Order.collection.listIndexes({maxTimeMS:1800}).toArray();
    return hasUniqueQuoteRequestIndex(indexes);
  }catch{return false;}
}

router.post('/enquiries/browser-session',throttle,async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!quoteOriginAllowed(req)){
    // This handshake cannot write an order. An older public workflow can be
    // selected only before the first save, never after an uncertain POST.
    return res.status(403).json({browserQuoteAvailable:false,message:'This site cannot start private browser quotes.'});
  }
  if(!process.env.JWT_SECRET||!await browserQuoteIndexReady())
    return res.status(503).json({browserQuoteAvailable:false,message:'Private browser quotes are unavailable.'});
  const existing=getQuoteSession(req);
  if(existing)return res.json({scope:existing.scope});
  const issued=issueQuoteSession(process.env.JWT_SECRET);
  res.cookie(quoteCookie,issued.cookie,{
    path:'/',httpOnly:true,secure:true,sameSite:'strict',maxAge:quoteSessionLifetime*1000,
  });
  res.status(201).json({scope:issued.scope});
});

async function captureEnquiry({productId,quantity,client,custom,personalisation,browser}){
  const product=await Listing.findOne({_id:productId,active:{$ne:false},published:{$ne:false}}).lean();
  if(!product)throw Object.assign(Error('Design unavailable.'),{quoteStatus:404});
  const doc=await mongoose.connection.db.collection('print_templates').findOne({_id:product._id});
  let printDesign;
  try{printDesign=snapshotTemplate(doc?.template,personalisation);}
  catch(e){throw Object.assign(e,{quoteStatus:409});}
  if(browser&&!printDesign)throw Object.assign(Error('Review the live design before saving.'),{quoteStatus:409});
  let price={unitPrice:0,basePaise:0,finalAmountPaise:null,taxPaise:0,deliveryPaise:0};
  try{price=calculateFinalPricing(product,Number(quantity));}catch{}
  const access=browser?{token:browser.trackingToken,hash:hashTrackingToken(browser.trackingToken)}:makeTrackingToken();
  const order=new Order({
    listing:product._id,productUuid:product.productUuid,title:cleanInput(product.title,200),
    quantity:Number(quantity),unitPrice:price.unitPrice||0,
    basePaise:price.basePaise||0,taxPaise:price.taxPaise||0,
    deliveryPaise:price.deliveryPaise||0,amountPaise:price.finalAmountPaise||0,
    customer:client,customization:custom,...(printDesign?{
      printDesign,templateUuid:doc?.templateUuid,designUuid:doc?.designUuid,designRevisionUuid:doc?.revisionUuid,
    }:{}),
    ...(browser?{browserQuoteRequestKey:browser.key,browserQuoteFingerprint:browser.fingerprint,
      originalPrintDesign:printDesign,originalQuoteCustomization:custom}:{}),
    trackingTokenHash:access.hash,status:'pending_quote',workflowStatus:'new_order'
  });
  history(order,'enquiry_created','Quotation requested through the website');
  await order.save();
  return {order,trackingToken:access.token};
}

// Save a quote enquiry as an order even while the merchant payment gateway is disabled.
router.post('/enquiries',throttle,async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const {productId,quantity,customer,customization,personalisation,browserQuote}=req.body||{};
  if(!reqOrder(productId,quantity))return res.status(400).json({message:'Invalid design or quantity.'});
  let client,custom;
  try{client=cleanCustomer(customer);custom=cleanCustomization(customization);}
  catch(e){return res.status(400).json({message:e.message});}
  try{
    if(browserQuote!==undefined){
      const session=quoteOriginAllowed(req)?getQuoteSession(req):null;
      if(!session)return res.status(403).json({message:'This browser quote session has expired. Check with the studio before saving it again.'});
      let fields;
      try{fields=sanitizeQuotePersonalisation(personalisation);}
      catch(e){return res.status(400).json({message:e.message});}
      const attempt=prepareBrowserQuote(session,browserQuote,process.env.JWT_SECRET,{
        productId:String(productId).toLowerCase(),quantity:Number(quantity),customer:client,
        customization:custom,personalisation:fields,
      });
      if(!attempt)return res.status(403).json({message:'This request does not belong to the current browser quote session.'});
      // Embedded legacy runs may disable automatic indexes. Never allow a
      // new browser-owned request without verifying the real unique barrier.
      if(!await browserQuoteIndexReady())
        return res.status(503).json({message:'Safe quote saving is temporarily unavailable; try again later.'});
      const result=await saveOrReplayBrowserQuote({
        attempt,
        lookup:key=>Order.collection.findOne({browserQuoteRequestKey:key},
          {projection:{_id:1,status:1,browserQuoteFingerprint:1}}),
        create:async()=>(await captureEnquiry({productId,quantity,client,custom,
          personalisation:fields,browser:attempt})).order,
      });
      // No notification is sent on save or replay; the customer opens WhatsApp explicitly.
      return res.status(result.created?201:200).json({orderRef:String(result.order._id),
        trackingToken:attempt.trackingToken,status:result.order.status??'pending_quote',replayed:!result.created,
        message:'Your quotation request has been saved.'});
    }
    const {order,trackingToken}=await captureEnquiry({productId,quantity,client,custom,personalisation});
    await notifyMIS(order,'order.enquiry.created');
    return res.status(201).json({orderRef:String(order._id),trackingToken,
      status:'pending_quote',message:'Your quotation request has been saved.'});
  }catch(e){
    if(e instanceof BrowserQuoteConflict)return res.status(409).json({message:e.message});
    if([404,409].includes(e.quoteStatus))return res.status(e.quoteStatus).json({message:e.message});
    // Never print database errors containing key values or customer input.
    console.error('Order enquiry could not be saved');
    return res.status(503).json({message:'Unable to save your request. Please contact our studio on WhatsApp.'});
  }
});

// Authenticated-by-token guest tracking: no public order ID lookup or PII response.
router.post('/track',throttle,async(req,res)=>{
  const orderRef=cleanInput(req.body?.orderRef,45),
    token=cleanInput(req.body?.trackingToken,70);
  if(!validId(orderRef)||!/^[a-f0-9]{64}$/.test(token))
    return res.status(400).json({message:'Invalid tracking details.'});
  try{
    const record=await Order.findOne({_id:orderRef,trackingTokenHash:hashTrackingToken(token)});
    if(!record)return res.status(404).json({message:'Order not found. Check your reference and tracking key.'});
    res.set('Cache-Control','no-store');
    res.json({order:publicOrderStatus(record)});
  }catch{res.status(503).json({message:'Tracking is temporarily unavailable.'});}
});

// The existing private link may revise the design while the studio is preparing it.
router.patch('/design',throttle,async(req,res)=>{
  const {customization,personalisation}=req.body||{};
  const orderRef=cleanInput(req.body?.orderRef,45),token=cleanInput(req.body?.trackingToken,70);
  if(!validId(orderRef)||!/^[a-f0-9]{64}$/.test(token)||
    !customization||typeof customization!=='object'||Array.isArray(customization))
    return res.status(400).json({message:'Invalid design update.'});
  res.set('Cache-Control','no-store');
  try{
    const order=await Order.findOne({_id:orderRef,trackingTokenHash:hashTrackingToken(token)})
      .select('+originalPrintDesign');
    if(!order)return res.sendStatus(404);
    if(!canEditOrderDesign(order))
      return res.status(409).json({message:'Design editing is closed while artwork is awaiting approval or in production.'});
    if(order.printDesign||personalisation){
      let revised;
      try{
        // Pre-style clients may update text without sending any style map.
        // New clients send an explicit empty map when clearing choices.
        const input=order.printDesign?.styles&&personalisation&&typeof personalisation==='object'&&
          !Array.isArray(personalisation)&&!Object.hasOwn(personalisation,'styles')?
          {...personalisation,styles:order.printDesign.styles}:personalisation;
        revised=snapshotTemplate(order.printDesign?.template,input);
      }
      catch(e){return res.status(400).json({message:e.message});}
      if(!order.originalPrintDesign)order.originalPrintDesign=order.printDesign;
      order.printDesign=revised;
    }
    order.customization=cleanCustomization(customization);
    history(order,'design_updated','Customer updated their personalisation','customer');
    await order.save();
    await notifyMIS(order,'order.design.updated');
    res.json({order:publicOrderStatus(order)});
  }catch(e){
    if(e.name==='VersionError')return res.status(409).json({message:'The order changed. Check its current status and try again.'});
    res.status(503).json({message:'Could not save your design.'});
  }
});

// Customers approve/reject an artwork proof only when the studio has submitted one.
router.post('/artwork-decision',throttle,async(req,res)=>{
  const orderRef=cleanInput(req.body?.orderRef,45),token=cleanInput(req.body?.trackingToken,70);
  const decision=cleanInput(req.body?.decision,32),note=cleanInput(req.body?.note,300);
  const revision=req.body?.proofRevision;
  res.set('Cache-Control','no-store');
  if(!validId(orderRef)||!/^[a-f0-9]{64}$/.test(token)||
    !['approve','request_changes'].includes(decision))
    return res.status(400).json({message:'Invalid approval request.'});
  if(!Number.isSafeInteger(revision)||revision<0)
    return res.status(409).json({message:'Reload this page and review the latest artwork before submitting a decision.'});
  try{
    const order=await Order.findOne({_id:orderRef,trackingTokenHash:hashTrackingToken(token)});
    if(!order)return res.sendStatus(404);
    if(!decideOrderProof(order,revision,decision))return res.status(409).json({message:proofConflict});
    history(order,decision==='approve'?'artwork_approved':'artwork_changes_requested',note,'customer',true,revision);
    await order.save();
    await notifyMIS(order,'order.artwork.decision');
    res.json({order:publicOrderStatus(order)});
  }catch(e){
    if(e.name==='VersionError')return res.status(409).json({message:proofConflict});
    res.status(503).json({message:'Could not save artwork decision.'});
  }
});

// Do not accept online payments without exact tax/delivery rules and merchant configuration.
router.post('/checkout',throttle,async(req,res)=>{
  return res.status(409).json({message:'New orders are placed via WhatsApp. Save a quotation request first.'});

});

router.post('/verify',throttle,async(req,res)=>{
  if(!enabled())return res.status(503).json({message:'Payments are not enabled.'});
  const {razorpay_order_id:orderId,razorpay_payment_id:paymentId,razorpay_signature:signature}=req.body||{};
  if(!/^order_[\w-]{5,80}$/.test(String(orderId||''))||
     !/^pay_[\w-]{5,80}$/.test(String(paymentId||'')))
    return res.status(400).json({verified:false,message:'Invalid payment reference.'});
  if(!isPaymentSignatureValid(orderId,paymentId,signature,process.env.RAZORPAY_KEY_SECRET))
    return res.status(400).json({verified:false,message:'Payment verification failed.'});
  try{
    const order=await Order.findOne({gatewayOrderId:orderId});
    if(!order)return res.status(404).json({verified:false,message:'Order not found.'});
    const response=await axios.get('https://api.razorpay.com/v1/payments/'+encodeURIComponent(paymentId),
      {auth:auth(),timeout:12000});
    const pay=response.data;
    if(pay.order_id!==orderId||pay.amount!==order.amountPaise||
      pay.currency!=='INR'||!['captured','authorized'].includes(pay.status))
      return res.status(409).json({verified:false,message:'Gateway payment details do not match.'});
    if(pay.status!=='captured')
      return res.status(202).json({verified:false,status:'pending_payment',orderRef:String(order._id)});
    if(order.gatewayPaymentId && order.gatewayPaymentId!==paymentId)
      return res.status(409).json({verified:false,message:'This order already has a different payment.'});
    await Order.updateOne({_id:order._id,status:'pending_payment'},
      {$set:{status:'paid',gatewayPaymentId:paymentId,paidAt:new Date()},
        $push:{history:{event:'payment_verified',note:'Gateway capture confirmed',
          by:'gateway',public:true}}});
    const saved=await Order.findById(order._id);
    await notifyMIS(saved,'order.payment.verified');
    res.json({verified:true,status:'paid',orderRef:String(order._id)});
  }catch(e){
    console.error('Payment confirmation failed',e.response?.status||cleanInput(e.message,100));
    res.status(502).json({verified:false,message:'Payment not confirmed yet. Please do not pay again.'});
  }
});

// HMAC-verified Razorpay raw body; idempotent capture and refund reconciliation.
router.post('/webhook',async(req,res)=>{
  const secret=process.env.RAZORPAY_WEBHOOK_SECRET;
  if(!secret||!Buffer.isBuffer(req.rawBody))return res.sendStatus(503);
  const expected=createHmac('sha256',secret).update(req.rawBody).digest('hex');
  if(!secureEqualHex(expected,req.get('x-razorpay-signature')))return res.sendStatus(401);
  const event=req.body?.event;
  const payment=req.body?.payload?.payment?.entity;
  const refund=req.body?.payload?.refund?.entity;
  try{
    if(event==='payment.captured'&&payment?.order_id&&payment?.id&&
      payment.currency==='INR'&&Number.isSafeInteger(payment.amount)){
      const update=await Order.findOneAndUpdate({
        gatewayOrderId:payment.order_id,amountPaise:payment.amount,
        status:'pending_payment'
      },{$set:{status:'paid',gatewayPaymentId:payment.id,paidAt:new Date()},
        $push:{history:{event:'payment_verified',note:'Gateway capture confirmed',
          by:'gateway',public:true}}},{returnDocument: 'after'});
      if(update)await notifyMIS(update,'order.payment.verified');
    }
    if(event==='refund.processed'&&refund?.id&&refund?.payment_id&&
      Number.isSafeInteger(refund.amount)&&refund.amount>0){
      const order=await Order.findOneAndUpdate({
        gatewayPaymentId:refund.payment_id,
        'refundRecords.refundId':{$ne:refund.id}
      },{$push:{refundRecords:{refundId:refund.id,amountPaise:refund.amount}}},{returnDocument: 'after'});
      if(order){
        const refundedPaise=order.refundRecords.reduce((n,r)=>n+(r.amountPaise||0),0);
        const fullyRefunded=refundedPaise>=order.amountPaise;
        await Order.updateOne({_id:order._id},{$set:{
          refundedPaise,...(fullyRefunded?{status:'refunded'}:{})
        },$push:{history:{event:'refund_processed',note:'Gateway refund confirmed',
          by:'gateway',public:true}}});
        await notifyMIS(order,'order.refund.processed');
      }
    }
    res.sendStatus(200);
  }catch(e){console.error('Order webhook error',cleanInput(e.message,100));res.sendStatus(500);}
});

// Calendar WhatsApp requests are counted separately, not financial/fulfilled orders.
router.get('/calendar-summary',staff,async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!canViewCalendarOrderSummary(req.user))return res.sendStatus(403);
  try{
    const summary=await readCalendarOrderSummary(mongoose.connection);
    res.json(summary??{available:false});
  }catch{res.status(503).json({message:'Calendar request counts are temporarily unavailable.'});}
});
const eligibleStaff={role:'staff',isActive:{$ne:false},'permissions.canManageOrders':{$ne:false}};
router.get('/assignees',staff,async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(!canAssignOrderTasks(req.user))return res.sendStatus(403);
  const term=cleanInput(req.query.q,80);
  const escaped=term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  try{
    const rows=await Users.find({...eligibleStaff,...(term?{User_name:{$regex:escaped,$options:'i'}}:{})})
      .setOptions({strictQuery:false}).select('_id User_name').sort({User_name:1,_id:1}).limit(101).lean();
    res.json({result:rows.slice(0,100).map(row=>({id:String(row._id),name:row.User_name})),hasMore:rows.length>100});
  }catch{res.status(503).json({message:'Staff list temporarily unavailable.'});}
});
const pageInteger=(value,fallback,max)=>{
  if(typeof value!=='string'||!/^\d+$/.test(value))return fallback;
  return Math.min(max,Math.max(1,Number(value)));
};
router.get('/',staff,async(req,res)=>{
  const page=pageInteger(req.query.page,1,10000),limit=pageInteger(req.query.limit,50,100);
  const filters=orderTaskScope(req.user,req.query.taskScope);
  if(!filters)return res.sendStatus(403);
  if(req.query.reference!==undefined){
    if(typeof req.query.reference!=='string'||!/^[a-f0-9]{24}$/i.test(req.query.reference))
      return res.status(400).json({message:'Enter a valid complete order reference.'});
    filters._id=req.query.reference;
  }
  if(req.query.workflowStatus && [
    'new_order','design_in_progress','awaiting_approval','ready_for_print',
    'in_print','post_print','ready','delivered','on_hold','cancelled'
  ].includes(req.query.workflowStatus))filters.workflowStatus=req.query.workflowStatus;
  try{
    const [orders,total]=await Promise.all([
      Order.find(filters).sort({createdAt:-1,_id:-1}).skip((page-1)*limit).limit(limit).lean(),
      Order.countDocuments(filters)
    ]);
    res.set('Cache-Control','no-store');
    res.json({result:orders.map(order=>productionOrderView(order,req.user)),total,page,limit,
      taskAccess:taskAccessFor(req.user)});
  }catch{res.status(503).json({message:'Order records are temporarily unavailable.'});}
});

router.patch('/:id',staff,async(req,res)=>{
  if(!validId(req.params.id))return res.sendStatus(400);
  const action=cleanInput(req.body?.action,40),value=req.body?.value;
  const allowed=action==='task'?canAssignOrderTasks(req.user):canPerformOrderAction(req.user,action,value);
  if(!allowed)return res.status(403).json({message:'Your role cannot perform this order action.'});
  const scope=orderTaskScope(req.user);
  if(!scope)return res.sendStatus(403);
  res.set('Cache-Control','no-store');
  try{
    const order=await Order.findOne({_id:req.params.id,...scope});
    if(!order)return res.sendStatus(404);
    const by=cleanInput(req.user?.username||'staff',80);
    if(action==='task'){
      if(['delivered','cancelled'].includes(order.workflowStatus))
        return res.status(409).json({message:'A finished order cannot be reassigned.'});
      let task;
      try{task=validateOrderTask(value);}catch(e){return res.status(422).json({message:e.message});}
      const assignee=!task.staffId?null:await Users.findOne({_id:task.staffId,...eligibleStaff})
        .setOptions({strictQuery:false}).select('_id User_name').lean();
      if(task.staffId&&!assignee)return res.status(422).json({message:'Choose an active production staff member.'});
      const entry=applyOrderTask(order,task,assignee?.User_name,req.user);
      if(entry){order.history.push(entry);await order.save();}
      // Internal planning must not emit a customer or MIS event.
      return res.json({order:productionOrderView(order,req.user)});
    }else if(action==='workflow'){
      if((requiresCurrentPrintApproval(value)||(order.productKind==='digital'&&value==='ready'))&&!hasCurrentApprovedProof(order))
        return res.status(409).json({message:printApprovalConflict});
      if(!canMoveOrder(order.workflowStatus,value,order.artworkStatus,order.productKind))
        return res.status(409).json({message:'Invalid next production step.'});
      const reopened=revokeProofForDesign(order,value);
      order.workflowStatus=value;
      history(order,'workflow_'+value,reopened?'Reopened for design; previous proof is no longer approved':'Moved by studio',
        by,true,requiresCurrentPrintApproval(value)?orderProofRevision(order):undefined);
    }else if(action==='submit_template'){
      if(!setOrderProof(order,'template'))
        return res.status(409).json({message:'No editable design or artwork approval is closed at this stage.'});
      history(order,'template_proof_sent','Personalised design ready for review',by,true,orderProofRevision(order));
    }else if(action==='submit_artwork'){
      const url=cleanInput(value,500);
      if(!/^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\//.test(url))
        return res.status(422).json({message:'Upload a Cloudinary image proof before requesting approval.'});
      if(!setOrderProof(order,'image',url))
        return res.status(409).json({message:'Artwork approval is closed at this stage.'});
      history(order,'artwork_proof_sent','Proof ready for customer review',by,true,orderProofRevision(order));
    }else if(action==='quotation'){
      if(order.status==='paid'||order.status==='refunded')
        return res.status(409).json({message:'A verified payment cannot be overwritten.'});
      const paise=Number(value);
      if(!Number.isSafeInteger(paise)||paise<100||paise>100000000)
        return res.status(422).json({message:'Enter a valid final quotation amount in paise.'});
      order.quotedAmountPaise=paise;order.status='quoted';
      history(order,'quotation_ready','Final quotation prepared by studio',by);
    }else if(action==='offline_payment'){
      const amount=Number(value?.amountPaise),ref=cleanInput(value?.reference,100);
      if(!Number.isSafeInteger(amount)||amount<=0||amount>100000000||ref.length<4)
        return res.status(422).json({message:'Enter a valid recorded amount and bank/payment reference.'});
      if(order.offlinePaymentReference===ref)
        return res.status(409).json({message:'This payment reference has already been recorded.'});
      order.offlineCollectedPaise+=amount;order.offlinePaymentReference=ref;
      history(order,'offline_payment_recorded','Offline collection recorded; verify against bank',by,false);
    }else if(action==='delivery'){
      const state=cleanInput(value?.status,40);
      if(!['not_dispatched','dispatched','delivered'].includes(state))
        return res.status(422).json({message:'Invalid delivery status.'});
      order.deliveryStatus=state;
      order.courierName=cleanInput(value?.courierName,80);
      order.trackingNumber=cleanInput(value?.trackingNumber,120);
      history(order,'delivery_'+state,'Shipment status updated',by);
    }else if(action==='note'){
      order.adminNotes=cleanInput(value,1000);
      history(order,'admin_note','Private staff note updated',by,false);
    }else return res.status(400).json({message:'Unsupported order update.'});
    await order.save();
    await notifyMIS(order,'order.updated');
    res.json({order:productionOrderView(order,req.user)});
  }catch(e){
    if(e.name==='VersionError')return res.status(409).json({message:'The order changed. Check its current status and try again.'});
    console.error('Order update failed',cleanInput(e.message,100));
    res.status(503).json({message:'Unable to update this order.'});
  }
});

router.post('/:id/sync',staff,async(req,res)=>{
  if(!canPerformOrderAction(req.user,'sync'))return res.sendStatus(403);
  if(!validId(req.params.id))return res.sendStatus(400);
  const order=await Order.findById(req.params.id);
  if(!order)return res.sendStatus(404);
  const outcome=await syncCommerceOrder(order,'order.resync');
  order.misSync=!outcome.configured?'not_configured':outcome.sent?'sent':'failed';
  if(outcome.sent)order.misSyncedAt=new Date();
  await order.save();
  res.json({status:order.misSync});
});

export default router;
