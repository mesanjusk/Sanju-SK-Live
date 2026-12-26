import express from 'express';
import cors from 'cors';
import path from 'node:path';

import imageRoutes from './routes/imageRoutes.js';
import assetRoutes from './routes/assetRoutes.js';
import mediaMaintenance from './routes/mediaMaintenance.js';
import listingRoutes, { afterCatalogWrite } from './routes/listing.js';
import categoryRoutes from './routes/categoryRoutes.js';
import subcategoryRoutes from './routes/subcategoryRoutes.js';
import titleRoutes from './routes/titleRoutes.js';
import instaUrlRoutes from './routes/instaUrlRouter.js';
import priceRoutes from './routes/priceRouter.js';
import userRoutes from './routes/userRoutes.js';
import confiRoutes from './routes/confiRoutes.js';
import religionRoutes from './routes/religionRoutes.js';
import bannerRoutes from './routes/bannerRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import workspaceSummaryRoutes from './routes/workspaceSummary.js';
import workspacePaymentsRoutes from './routes/workspacePayments.js';
import googleDriveRoutes from './routes/googleDriveRoutes.js';
import autoReplyRoutes from './routes/autoReplyRoutes.js';
import webhookRoutes from './routes/webhookRoutes.js';
import leadRoutes from './routes/leadRoutes.js';
import inboxRoutes from './routes/inboxRoutes.js';
import videoRoutes from './routes/videoRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import customerOrderLookupRoutes from './routes/customerOrderLookup.js';
import printTemplateRoutes from './routes/printTemplates.js';
import pdfStudioAuth from './routes/pdfStudioAuth.js';
import calendarAuthRoutes from './routes/calendarAuth.js';
import {verifyToken} from './utils/authMiddleware.js';
import { createSeoRouter } from './routes/seoRoutes.js';
import { misCatalogueEnabled } from './utils/misReadOnly.js';
import googleMerchantFeedRoutes from './routes/googleMerchantFeed.js';
import mongoose from 'mongoose';
import Listing from './models/Listing.js';
import CommerceOrder from './models/Order.js';
import { createPlatformRouter } from './platform/router.js';
import { createProductCatalogueRouter } from './routes/productCatalogue.js';
import { createMisCatalogueRouter } from './routes/misCatalogue.js';
import { createShopCartRouter } from './routes/shopCart.js';
import { createCartOrdersRouter } from './routes/cartOrders.js';
import { createStorefrontRouter, safeDb } from './routes/storefront.js';
import { createStorefrontAdminRouter } from './routes/storefrontAdmin.js';
import { createStorefrontService } from './platform/storefront/service.js';
import { cleanAttribution, recordEnquiry } from './platform/storefront/leads.js';
import { forMisInbox } from './platform/storefront/journey.js';
import { effectiveWhatsappNumber } from './routes/confiRoutes.js';
import { syncCommerceOrder } from './utils/orderSync.js';
import User from './models/User.js';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import cloudinary from './utils/cloudinary.js';
import { CUSTOMER_PHOTO_MAX_BYTES } from './platform/customerAssets.js';

const customerPhotoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: CUSTOMER_PHOTO_MAX_BYTES, files: 1, fields: 0, parts: 1 } }).single('photo');
import { isUuid } from './platform/designStore.js';

// Shared by the design studio and the shop's print studio.
const customerPhotos = {
  parsePhoto: (req, res) => new Promise(resolve => customerPhotoUpload(req, res, error => resolve(error || !req.file ? null : req.file))),
  // Customer photos get a random, unlisted name in their own folder (never deduplicated across customers).
  uploadCustomerPhoto: buffer => new Promise((resolve, reject) => {
    cloudinary.uploader.upload_stream({
      folder: 'sk-customer-uploads', public_id: randomUUID(), overwrite: false,
      resource_type: 'image', allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
    }, (error, result) => (error ? reject(error) : resolve(result))).end(buffer);
  }),
};

const safeWebsiteDb = safeDb(() => mongoose.connection.db);

export function createStoreApp({ uploadsDirectory = path.resolve('uploads') } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  app.use('/api/workspace/customers', customerOrderLookupRoutes);
  app.use(express.json({ limit: '20mb', verify(req,_res,buffer){
    if(/^\/api\/(orders\/)?webhook/i.test(req.originalUrl))req.rawBody=Buffer.from(buffer);
  } }));
  app.use(express.urlencoded({ extended: true, limit: '20mb' }));
  app.use('/uploads', express.static(uploadsDirectory));

  // Enforce admin permissions server-side. Public catalog and lead submissions remain accessible.
  const guardedWrites=[
    ['/api/listings','canManageProducts'],['/api/images','canManageProducts'],
    ['/api/categories','canManageCategories'],['/api/subcategories','canManageCategories'],
    ['/api/banners','canManageBanners'],['/api/videos','canManageProducts'],
    ['/api/titles','canManageProducts'],['/api/prices','canManageProducts'],
    ['/api/religions','canManageProducts'],['/api/confi','canManageSettings'],
    ['/api/instas','canManageProducts']
  ];
  function requireRole(req,res,next,permission){
    verifyToken(req,res,()=>{
      if(req.user?.role==='admin' || (req.user?.permissions?.[permission]===true)){
        next();return;
      }
      res.status(403).json({message:'Not authorized for this action.'});
    });
  }
  app.use((req,res,next)=>{
    if(req.method==='OPTIONS')return next();
    const pathname=req.path.toLowerCase();
    if(pathname.startsWith('/api/google-drive')||pathname.startsWith('/api/inbox')||
       pathname.startsWith('/api/auto-reply'))
      return requireRole(req,res,next,'canManageWhatsApp');
    if((pathname.startsWith('/api/leads') && req.method!=='POST') ||
       (pathname.startsWith('/api/leads/') && req.method==='POST'))
      return requireRole(req,res,next,'canManageLeads');
    if(pathname==='/api/analytics/summary' || pathname==='/api/analytics/insights')
      return requireRole(req,res,next,'canViewAnalytics');
    if(pathname.startsWith('/api/confi/settings'))
      return requireRole(req,res,next,'canManageSettings');
    if(!['GET','HEAD'].includes(req.method)){
      const found=guardedWrites.find(([prefix])=>pathname.startsWith(prefix));
      if(found)return requireRole(req,res,next,found[1]);
    }
    next();
  });

  // Website details, approved prices and clean categories on top of the MIS catalogue.
  const storefront = createStorefrontService({ getDb: () => safeWebsiteDb() });
  const misCatalogue = createMisCatalogueRouter({ mongoose, decorate: storefront.decorate });
  const catalog = Object.assign((options) => misCatalogue.catalog(options), { settings: () => storefront.current()?.settings });
  const storefrontRouter = createStorefrontRouter({
    getDb: () => mongoose.connection.db, catalog, quote: misCatalogue.quote, newId: id => new mongoose.Types.ObjectId(id),
    // A slow Meta lookup must not hold up a page; the shop's own number is used meanwhile.
    whatsappNumber: () => Promise.race([effectiveWhatsappNumber(), new Promise(resolve => { setTimeout(resolve, 800, '').unref(); })]).catch(() => ''),
    onDecision: order => syncCommerceOrder(forMisInbox(order), 'order.updated'),
  });
  app.use(createSeoRouter({ misCatalog: misCatalogueEnabled() ? misCatalogue.seoCatalog : undefined }));
  app.use('/feeds',googleMerchantFeedRoutes);
  app.use('/api/images', imageRoutes);
  app.use('/api/assets', assetRoutes);
  app.use('/api/media-maintenance',mediaMaintenance);
  app.use('/api/listings', listingRoutes);
  app.use('/api/categories', categoryRoutes);
  app.use('/api/subcategories', subcategoryRoutes);
  app.use('/api/titles', titleRoutes);
  app.use('/api/instas', instaUrlRoutes);
  app.use('/api/prices', priceRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/confi', confiRoutes);
  app.use('/api/religions', religionRoutes);
  app.use('/api/banners', bannerRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/workspace', workspaceSummaryRoutes);
  app.use('/api/workspace/payments', workspacePaymentsRoutes);
  app.use('/api/google-drive', googleDriveRoutes);
  app.use('/api/auto-reply', autoReplyRoutes);
  app.use('/api/webhook', webhookRoutes);
  app.use('/api/leads', leadRoutes);
  app.use('/api/inbox', inboxRoutes);
  app.use('/api/videos', videoRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/print-templates',printTemplateRoutes);
  app.use('/api/calendar-auth',calendarAuthRoutes);
  app.use('/api/pdf-studio-auth',pdfStudioAuth);
  // Read-only products and prices from the live MIS database (off by default).
  app.use('/api/mis-catalogue', misCatalogue);
  // Website cart for MIS products, kept per browser until the customer registers.
  app.use('/api/shop', createShopCartRouter({
    getDb: () => mongoose.connection.db, catalog: misCatalogue.catalog, quote: storefrontRouter.cartQuote, ...customerPhotos, newId: id => new mongoose.Types.ObjectId(id),
    // Each cart request also becomes a lead, and reaches the MIS website inbox when that link is set up.
    onRequest: async (db, order, body) => {
      const view = (await misCatalogue.catalog()).storefront.view;
      await Promise.allSettled([
        // Without a number there is nobody to follow up; the order itself is saved either way.
        order.customer?.mobile && recordEnquiry(db, {
          kind: 'cart', name: order.customer.name, mobile: order.customer.mobile, city: order.delivery?.city, weddingDate: order.weddingDate, deliveryDate: order.neededBy,
          quantity: order.lines[0]?.options?.qty, message: order.notes, attribution: cleanAttribution(body?.attribution), attemptId: 'order-' + order.orderUuid.replaceAll('-', ''), consent: body?.followUpConsent === true,
        }, { products: order.lines.map(l => view.byUuid.get(l.productUuid) || (l.website && { productUuid: l.productUuid, name: l.title, url: '/catalogue/' + l.productUuid })).filter(Boolean), estimatePaise: Math.round((order.estimate || 0) * 100), reference: order.orderNumber }),
        syncCommerceOrder(forMisInbox(order), 'order.enquiry.created'),
      ]);
    },
  }));
  // Home page, catalogue, estimates, enquiries, shortlists and request status.
  app.use('/api/storefront', storefrontRouter);
  app.use('/api/workspace/storefront', createStorefrontAdminRouter({
    verify: verifyToken, getDb: () => mongoose.connection.db, catalog: misCatalogue.catalog, refresh: misCatalogue.refresh, newId: id => new mongoose.Types.ObjectId(id),
    staff: () => User.find({ isActive: { $ne: false } }).select('User_name').sort({ User_name: 1 }).lean(),
  }));
  // The orders confirmed from that cart, for staff.
  app.use('/api/workspace/cart-orders', createCartOrdersRouter({
    verify: verifyToken, getDb: () => mongoose.connection.db, catalog: misCatalogue.catalog, newId: id => new mongoose.Types.ObjectId(id),
    onChange: order => syncCommerceOrder(forMisInbox(order), 'order.updated'),
  }));
  // Platform core: SK Design Studio, unified orders, print planning, RBAC.
  app.use('/api/platform/catalogue', createProductCatalogueRouter({
    verify: verifyToken,
    getDb: () => mongoose.connection.db,
    toId: id => new mongoose.Types.ObjectId(String(id)),
    newId: () => new mongoose.Types.ObjectId(),
    onCatalogWrite: afterCatalogWrite,
  }));
  app.use('/api/platform', createPlatformRouter({
    verify: verifyToken,
    getDb: () => mongoose.connection.db,
    findProduct: productUuid => isUuid(productUuid)
      ? Listing.findOne({ productUuid }).select('+productMaster').lean()
      : null,
    findByIdempotency: key => CommerceOrder.findOne({ idempotencyKey: key }).lean(),
    insertOrder: doc => CommerceOrder.create(doc),
    ...customerPhotos,
  }));

  app.get('/api/ping', (req, res) => res.status(200).send('✅ Backend is alive!'));
  return app;
}
