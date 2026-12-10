import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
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
export default mongoose.model('Listing', listingSchema);

