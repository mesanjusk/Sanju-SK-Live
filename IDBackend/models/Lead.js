import mongoose from 'mongoose';
import { webModelCollection } from '../utils/webCollections.js';

const leadSchema = new mongoose.Schema({
  phone:       { type: String },
  name:        { type: String },
  productId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Listing' },
  productName: { type: String },
  message:     { type: String },
  source:      { type: String, enum: ['whatsapp', 'web', 'manual'], default: 'whatsapp' },
  status:      { type: String, enum: ['new', 'contacted', 'qualified', 'closed', 'lost'], default: 'new' },
  assignedTo:  { type: mongoose.Schema.Types.ObjectId, ref: 'Users' },
  notes:       { type: String, default: '' },
  // Added by the storefront pipeline (platform/storefront/leads.js). `status`
  // above is still written for every stage, for screens that only know it.
  leadUuid:    { type: String },
  stage:       { type: String },
  openKey:     { type: String },
  city: String, weddingDate: String, deliveryDate: String, quantity: Number, budget: String, estimatePaise: Number,
  products:    { type: [{ _id: false, productUuid: String, title: String, code: String, url: String }], default: undefined },
  attribution: { type: mongoose.Schema.Types.Mixed, default: undefined },
  consent:     { type: mongoose.Schema.Types.Mixed, default: undefined },
  history:     { type: [mongoose.Schema.Types.Mixed], default: undefined },
  followUpAt: Date, lastEnquiryAt: Date, closedAt: Date, enquiryCount: Number, attempts: { type: [String], default: undefined },
}, { timestamps: true });

export default mongoose.model('Lead', leadSchema, webModelCollection('Lead'));
