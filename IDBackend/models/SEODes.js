import mongoose from 'mongoose';
import { webModelCollection } from '../utils/webCollections.js';

const seodesSchema = new mongoose.Schema({
  seodes_uuid: { type: String }, 
  name: { type: String, required: true },
});

export default mongoose.model('SEODes', seodesSchema, webModelCollection('SEODes'));
