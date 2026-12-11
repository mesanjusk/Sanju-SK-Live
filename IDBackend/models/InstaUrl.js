import mongoose from 'mongoose';
import { webModelCollection } from '../utils/webCollections.js';

const instaUrlSchema = new mongoose.Schema({
  instaUrl_uuid: { type: String }, 
  name: { type: String, required: true },
});

export default mongoose.model('Instaurl', instaUrlSchema, webModelCollection('Instaurl'));
