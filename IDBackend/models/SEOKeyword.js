import mongoose from 'mongoose';
import { webModelCollection } from '../utils/webCollections.js';

const seokeywordSchema = new mongoose.Schema({
  seokeyword_uuid: { type: String }, 
  name: { type: String, required: true },
});

export default mongoose.model('SEOKeyword', seokeywordSchema, webModelCollection('SEOKeyword'));
