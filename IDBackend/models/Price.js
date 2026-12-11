import mongoose from 'mongoose';
import { webModelCollection } from '../utils/webCollections.js';

const priceSchema = new mongoose.Schema({
  price_uuid: { type: String }, 
  price: { type: Number, required: true },
});

export default mongoose.model('Price', priceSchema, webModelCollection('Price'));
