import mongoose from 'mongoose';
import 'dotenv/config';
import Listing from '../models/Listing.js';
import {backfillListingSlugs} from '../utils/productSeo.js';
import {websiteDatabaseName} from '../utils/websiteDatabaseGuard.js';
if(!process.env.MONGO_URI)throw new Error('MONGO_URI must be configured');
websiteDatabaseName(process.env.MONGO_URI,mongoose.mongo.MongoClient);
try{await mongoose.connect(process.env.MONGO_URI);console.log('Product slugs backfilled:',await backfillListingSlugs(Listing));}
finally{await mongoose.disconnect();}
