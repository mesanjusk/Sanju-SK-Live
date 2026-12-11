import mongoose from 'mongoose';
import { webModelCollection } from '../utils/webCollections.js';

const religionSchema = new mongoose.Schema({
  religion_uuid: { type: String }, 
  name: { type: String, required: true },
});

export default mongoose.model('Religion', religionSchema, webModelCollection('Religion'));
