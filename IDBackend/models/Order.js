import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import { webModelCollection } from '../utils/webCollections.js';
import {quoteRequestIndex} from '../utils/browserQuote.js';

const taskSnapshot=new mongoose.Schema({
  staffId:{type:String,default:null},staffName:String,priority:String,dueDate:String,
},{_id:false});
const historyEntry=new mongoose.Schema({
  event:{type:String,required:true},note:{type:String,default:''},
  by:{type:String,default:'system'},public:{type:Boolean,default:false},
  proofRevision:{type:Number,min:0},
  actorId:String,
  taskBefore:{type:taskSnapshot,default:undefined},
  taskAfter:{type:taskSnapshot,default:undefined},
  createdAt:{type:Date,default:Date.now}
},{_id:false});
const OrderSchema=new mongoose.Schema({
  orderUuid: {type:String,immutable:true},
  // Human-readable reference shown to customers and staff (SK-YYMMDD-XXXXX).
  orderNumber:{type:String,immutable:true},
  // Retry-safe creation: the same client attempt never makes two orders.
  idempotencyKey:{type:String,immutable:true,select:false},
  productKind:{type:String,enum:['physical','digital','hybrid'],default:'physical'},
  variantCode:{type:String,default:''},
  deliveryMethod:{type:String,enum:['pickup','courier','digital','whatsapp',''],default:''},
  designDocumentHash:{type:String,immutable:true},
  productUuid:{type:String,immutable:true},
  templateUuid:{type:String,immutable:true},
  designUuid:{type:String,immutable:true},
  designRevisionUuid:{type:String,immutable:true},
  listing:{type:mongoose.Schema.Types.ObjectId,ref:'Listing',required:true},
  title:{type:String,required:true},
  quantity:{type:Number,required:true,min:1},
  unitPrice:{type:Number,required:true,min:0},
  basePaise:{type:Number,default:0,min:0},
  taxPaise:{type:Number,default:0,min:0},
  deliveryPaise:{type:Number,default:0,min:0},
  amountPaise:{type:Number,default:0,min:0},
  taxIncluded:{type:Boolean,default:false},
  currency:{type:String,default:'INR',enum:['INR']},
  customer:{
    name:{type:String,required:true},phone:{type:String,required:true},
    address:{type:String,default:''},instructions:{type:String,default:''}
  },
  originalPrintDesign:{ type:mongoose.Schema.Types.Mixed, select:false },
  originalQuoteCustomization:{type:mongoose.Schema.Types.Mixed,select:false},
  browserQuoteRequestKey:{type:String,select:false},
  browserQuoteFingerprint:{type:String,select:false},
  printDesign:{type:mongoose.Schema.Types.Mixed,default:undefined},
  approvalSource:{type:String,enum:['template','image'],default:'image'},
  customization:{
    size:{type:String,default:''},material:{type:String,default:''},
    deadline:{type:String,default:''},artworkNotes:{type:String,default:''}
  },
  status:{type:String,default:'pending_quote',
    enum:['pending_quote','quoted','pending_payment','paid','refunded']},
  workflowStatus:{type:String,default:'new_order',
    enum:['new_order','design_in_progress','awaiting_approval','ready_for_print',
      'in_print','post_print','ready','delivered','on_hold','cancelled']},
  artworkStatus:{type:String,default:'not_submitted',
    enum:['not_submitted','awaiting_approval','approved','revision_requested']},
  artworkPreviewUrl:{type:String,default:''},
  proofRevision:{type:Number,default:0,min:0},
  assignedStaffId:{type:mongoose.Schema.Types.ObjectId,ref:'Users',default:null},
  assignedStaffName:{type:String,default:''},
  taskPriority:{type:String,enum:['low','normal','high','urgent'],default:'normal'},
  taskDueDate:{type:String,default:''},
  deliveryStatus:{type:String,default:'not_dispatched',
    enum:['not_dispatched','dispatched','delivered']},
  trackingNumber:{type:String,default:''},
  courierName:{type:String,default:''},
  adminNotes:{type:String,default:''},
  quotedAmountPaise:{type:Number,default:0,min:0},
  offlineCollectedPaise:{type:Number,default:0,min:0},
  offlinePaymentReference:{type:String,default:''},
  trackingTokenHash:{type:String,select:false},
  history:{type:[historyEntry],default:[]},
  misSync:{type:String,default:'not_configured',enum:['not_configured','pending','sent','failed']},
  misSyncedAt:Date,
  gatewayOrderId:{type:String,unique:true,sparse:true},
  gatewayPaymentId:{type:String},
  refundRecords:{type:[new mongoose.Schema({refundId:{type:String},amountPaise:{type:Number}},
    {_id:false})],default:[]},
  refundedPaise:{type:Number,default:0,min:0},
  paidAt:Date
},{timestamps:true,optimisticConcurrency:true});
OrderSchema.pre('validate',function(next){
  if(this.isNew && !this.orderUuid)this.orderUuid=randomUUID();
  next();
});
OrderSchema.index({orderUuid:1},{unique:true,sparse:true});
OrderSchema.index({orderNumber:1},{unique:true,partialFilterExpression:{orderNumber:{$type:'string'}}});
OrderSchema.index({idempotencyKey:1},{unique:true,partialFilterExpression:{idempotencyKey:{$type:'string'}}});
OrderSchema.index({createdAt:-1,workflowStatus:1});
OrderSchema.index({trackingTokenHash:1},{sparse:true});
OrderSchema.index({browserQuoteRequestKey:1},{name:quoteRequestIndex,sparse:true,unique:true});
OrderSchema.index({'customer.phone':1,_id:-1});
OrderSchema.index({assignedStaffId:1,createdAt:-1,_id:-1});
export default mongoose.model('CommerceOrder', OrderSchema, webModelCollection('CommerceOrder'));
