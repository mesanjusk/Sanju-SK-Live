import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import { webModelCollection } from '../utils/webCollections.js';
import {canonicalProductUuid,productUuidIndexKey,productUuidIndexOptions} from '../utils/productUuid.js';
import {slugForListing} from '../utils/productSeo.js';

const quantityPricingSchema = new mongoose.Schema({
  minQty: { type: Number, required: true },
  maxQty: { type: Number },
  price: { type: Number, required: true },
}, { _id: false });

const variantPriceSchema = new mongoose.Schema({
  minQty: { type: Number, required: true },
  maxQty: { type: Number, default: null },
  unitPricePaise: { type: Number, required: true },
}, { _id: false });

const masterVariantSchema = new mongoose.Schema({
  code: { type: String, required: true },
  name: { type: String, required: true },
  size: String,
  material: String,
  customization: String,
  active: { type: Boolean, default: true },
  pricing: [variantPriceSchema],
}, { _id: false });

const productMasterSchema = new mongoose.Schema({
  revision: { type: Number, required: true },
  kind: { type: String, enum: ['physical','digital','hybrid'], required: true },
  variants: [masterVariantSchema],
  showForQuotes: { type: Boolean, default: false },
}, { _id: false });

// Product form sections B, C, D and E (see utils/productForm.js).
const displayMediaSchema = new mongoose.Schema({
  assetUuid: String,
  legacyUrl: String,
  url: String,
  kind: { type: String, enum: ['thumbnail','photo','mockup','sample','video'], required: true },
  alt: { type: String, default: '' },
  resourceType: String,
}, { _id: false });
const templateMediaSchema = new mongoose.Schema({
  assetUuid: { type: String, required: true },
  url: String,
  name: String,
  role: { type: String, enum: ['blank','front','back','page','png','svg','background','decorative','logo','layers'], required: true },
  page: Number,
}, { _id: false });
const designSpecSchema = new mongoose.Schema({
  unit: { type: String, enum: ['mm','cm','in'] },
  width: Number,
  height: Number,
  pages: Number,
}, { _id: false });
const productionSchema = new mongoose.Schema({
  unit: { type: String, enum: ['mm','cm','in'] },
  printWidth: Number,
  printHeight: Number,
  dpi: Number,
  bleed: Number,
  safeMargin: Number,
  paperSize: String,
  paperMaterial: String,
  duplex: { type: String, enum: ['single','double'] },
  digitalFormats: [String],
  deliveryMethods: [String],
}, { _id: false });

const listingSchema = new mongoose.Schema({
  productUuid: {type:String,immutable:true,match:canonicalProductUuid},
  title: { type: String, required: true },
  // Permanently preserve the pre-enrichment title/description for safe rollback.
  originalTitle: {type:String},
  originalDescription: {type:String},
  originalSeoTitle: {type:String},
  originalSeoDescription: {type:String},
  seoEnrichmentVersion: {type:String},
  seoEnrichedAt: {type:Date},
  slug: { type:String, trim:true, lowercase:true },
  active: { type:Boolean, default:true },
  published: { type:Boolean, default:true },
  searchIndexable: { type:Boolean, default:true },
  material: { type:String, default:'' },
  customizationDetails: { type:String, default:'' },
  updatedAt: { type:Date, default:Date.now },
  description: { type: String, default: '' },
  category: String,
  subcategory: String,
  price: { type: Number, default: 0 },
  religions: String,
  size: String,
  badge: { type: String, default: '' },
  images: { type: [String], validate: v => v.length <= 4 },
  // Parallel to legacy URLs; null denotes an unregistered legacy asset.
  imageAssetIds: { type: [String], default: [] },
  youtubeUrl: { type: String, default: '' },
  instagramUrl: { type: String, default: '' },
  quantityPricing: { type: [quantityPricingSchema], default: [] },
  productMaster: { type: productMasterSchema, select: false },
  seoTitle: { type: String, default: '' },
  seoDescription: { type: String, default: '' },
  seoKeywords: { type: String, default: '' },
  favorite: { type: String, default: '0' },
  sku: { type: String, trim: true },
  renderer: { type: String, enum: ['print','calendar','wedding-pdf','einvite'] },
  displayMedia: { type: [displayMediaSchema], default: undefined },
  templateMedia: { type: [templateMediaSchema], default: undefined },
  designSpec: { type: designSpecSchema, default: undefined },
  production: { type: productionSchema, default: undefined },
  createdAt: { type: Date, default: Date.now },
});


listingSchema.pre('validate',function(next){
 if(this.isNew && !this.productUuid)this.productUuid=randomUUID();
 if(!this.slug && this.title)this.slug=slugForListing(this.title,this._id);
 next();
});
listingSchema.index(productUuidIndexKey,productUuidIndexOptions);
listingSchema.index({slug:1},{unique:true,partialFilterExpression:{slug:{$type:'string'}}});
listingSchema.index({category:1,createdAt:-1});
listingSchema.index({subcategory:1,createdAt:-1});
listingSchema.index({createdAt:-1});
listingSchema.index({active:1,category:1,createdAt:-1});
export default mongoose.model('Listing', listingSchema, webModelCollection('Listing'));

