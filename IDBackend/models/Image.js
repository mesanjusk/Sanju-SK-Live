import mongoose from 'mongoose';
import { webModelCollection } from '../utils/webCollections.js';

const imageSchema = new mongoose.Schema({
  assetId: {type:String,default:''},
  url: String,
  public_id: String,
  title: String,
  category: String,
  subcategory: String,
  price: Number,
  instagramUrl: String,
  size: String,
  religions: String,
  seoTitle: String,
  seoDescription: String,
  seoKeywords: String
});

export default mongoose.model('Image', imageSchema, webModelCollection('Image'));
