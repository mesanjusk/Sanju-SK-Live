// Mongoose-aware helpers on top of utils/collectionPrefix.mjs.
import mongoose from 'mongoose';
import { webCollection } from './collectionPrefix.mjs';

export * from './collectionPrefix.mjs';

// Physical name for a Mongoose model, keeping Mongoose's default plural.
export function webModelCollection(modelName, env = process.env) {
  return webCollection(mongoose.pluralize()(modelName), env);
}
