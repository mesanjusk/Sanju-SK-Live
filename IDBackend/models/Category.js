// models/Category.js
import mongoose from 'mongoose';
import { webModelCollection } from '../utils/webCollections.js';

const categorySchema = new mongoose.Schema({
  name: { type: String, required: true },
  imageUrl: { type: String, required: true }
});

export default mongoose.model('Category', categorySchema, webModelCollection('Category'));
