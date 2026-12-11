import mongoose from 'mongoose';
import { webModelCollection } from '../utils/webCollections.js';

const seotitleSchema = new mongoose.Schema({
  seotitle_uuid: { type: String }, 
  name: { type: String, required: true },
});

export default mongoose.model('SEOTitle', seotitleSchema, webModelCollection('SEOTitle'));
