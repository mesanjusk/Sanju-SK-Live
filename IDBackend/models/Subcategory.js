import mongoose from 'mongoose';
import { webModelCollection } from '../utils/webCollections.js';

const subcategorySchema = new mongoose.Schema({
  name: { type: String, required: true },
  imageUrl: { type: String, required: true },
  categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true }
});

export default mongoose.model('Subcategory', subcategorySchema, webModelCollection('Subcategory'));
