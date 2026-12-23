import express from 'express';
import multer from 'multer';
import { CloudinaryStorage } from '../utils/cloudinaryStorage.js';
import cloudinary from '../utils/cloudinary.js';
import Banner from '../models/Banner.js';
import {assetCollection,registerPublicUpload} from '../utils/assetLibrary.js';

const router = express.Router();

const storage = new CloudinaryStorage({
  cloudinary,
  includeUploadMetadata:true,
  params: {
    folder: 'sk-banners',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
    resource_type:'image', overwrite:false,
  },
});

const upload = multer({ storage,limits:{fileSize:10*1024*1024,files:1,fields:5,parts:6} });
async function bannerAsset(req){
 if(req.file)return registerPublicUpload(req.file.uploadMetadata,{name:req.file.originalname,source:'banner'});
 if(typeof req.body?.assetId!=='string'||!/^[a-f0-9]{64}$/.test(req.body.assetId))return null;
 return assetCollection().findOne({_id:req.body.assetId,visibility:'public',status:'active',resourceType:'image'});
}

router.post('/', upload.single('image'), async (req, res) => {
  try {
    const { name, altText, ctaUrl } = req.body;
    const asset=await bannerAsset(req);
    if(!asset)return res.status(400).json({message:'Choose a valid public library image.'});
    const banner = new Banner({
      name,
      imageUrl: asset.originalUrl,
      public_id: asset.publicId,
      assetId:asset._id,
      altText,
      ctaUrl,
    });
    await banner.save();
    res.status(201).json(banner);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/', async (req, res) => {
  try {
    const banners = await Banner.find().sort({ createdAt: -1 });
    res.json(banners);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    await Banner.findByIdAndDelete(req.params.id);
    // Remove this usage only. Other products or historical designs may reference the master.
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { name, altText, ctaUrl } = req.body;
    const asset=req.body.assetId?await bannerAsset(req):null;
    if(req.body.assetId&&!asset)return res.status(400).json({message:'Choose a valid public library image.'});
    const banner = await Banner.findByIdAndUpdate(req.params.id, { name, altText, ctaUrl,...(asset?{imageUrl:asset.originalUrl,public_id:asset.publicId,assetId:asset._id}:{}) }, { returnDocument: 'after' });
    res.json(banner);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
