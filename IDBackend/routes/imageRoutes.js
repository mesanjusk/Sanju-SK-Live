// server/routes/imageRoutes.js
import express from 'express';
import multer from 'multer';
import { CloudinaryStorage } from '../utils/cloudinaryStorage.js';
import cloudinary from '../utils/cloudinary.js';
import Image from '../models/Image.js';
import {registerPublicUpload} from '../utils/assetLibrary.js';


const router = express.Router();

// Cloudinary storage setup
const storage = new CloudinaryStorage({
  cloudinary,includeUploadMetadata:true,
  params: {
    folder: 'mern-images',
    allowed_formats: ['jpg', 'jpeg', 'png'],
  },
});
const upload = multer({ storage });


// Upload image
router.post('/',upload.single('image'), async (req, res) => {
  const { title, category, subcategory,
      price,
      instagramUrl,
      size,
      religions,
      seoTitle,
      seoDescription,
      seoKeywords } = req.body;
   const { path, url, filename, public_id } = req.file||{};

  if(!req.file)return res.status(400).json({message:'Choose an image.'});
  try{
  const asset=await registerPublicUpload(req.file.uploadMetadata,{name:title||req.file.originalname,source:'legacy-image'});
  const newImage = new Image({
    assetId:asset._id,
    title, category, subcategory,
      price,
      instagramUrl,
      size,
      religions,
      seoTitle,
      seoDescription,
      seoKeywords,
      url: url || path,
     public_id: public_id || filename,
  });

  await newImage.save();
  res.status(201).json(newImage);
  }catch{return res.status(502).json({message:'Media registration failed.'})}
});

// Get all images
router.get('/', async (req, res) => {
  const images = await Image.find().sort({ _id: -1 });
  res.json(images);
});

export default router;
