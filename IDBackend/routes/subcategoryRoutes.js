// routes/subcategoryRoutes.js
import express from 'express';
import multer from 'multer';
import { CloudinaryStorage } from '../utils/cloudinaryStorage.js';
import cloudinary from '../utils/cloudinary.js';
import Subcategory from '../models/Subcategory.js';
import {invalidateGoogleMerchantFeed} from '../utils/googleMerchantCache.js';

const router = express.Router();

// Cloudinary Storage for multer (subcategory folder)
const storage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: 'subcategories',
    allowed_formats: ['jpg', 'png', 'jpeg', 'webp'],
    transformation: [{ width: 500, height: 500, crop: 'limit' }],
  },
});

const upload = multer({ storage });

// POST /api/subcategories - Upload subcategory with image
router.post('/', upload.single('image'), async (req, res) => {
  try {
    const { name, categoryId } = req.body;
    const file = req.file;

    if (!name || !categoryId || !file) {
      return res
        .status(400)
        .json({ message: 'Name, categoryId, and image are required.' });
    }

    const imageUrl = file.path;

    const subcategory = new Subcategory({ name, imageUrl, categoryId });
    await subcategory.save();

    invalidateGoogleMerchantFeed();
    res.status(201).json(subcategory);
  } catch (err) {
    console.error('Error uploading subcategory:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /api/subcategories - List all subcategories with category name
router.get('/', async (req, res) => {
  try {
    const subcategories = await Subcategory.find().populate('categoryId', 'name');
    res.json(subcategories);
  } catch (err) {
    console.error('Error fetching subcategories:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE /api/subcategories/:id - Delete subcategory
router.delete('/:id', async (req, res) => {
  try {
    await Subcategory.findByIdAndDelete(req.params.id);
    invalidateGoogleMerchantFeed();
    res.json({ message: 'Subcategory deleted' });
  } catch (err) {
    console.error('Error deleting subcategory:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/subcategories/:id - Update subcategory name, categoryId, or image
router.put('/:id', upload.single('image'), async (req, res) => {
  try {
    const { name, categoryId } = req.body;

    const updatedData = {};
    if (name) updatedData.name = name;
    if (categoryId) updatedData.categoryId = categoryId;
    if (req.file) updatedData.imageUrl = req.file.path;

    const subcategory = await Subcategory.findByIdAndUpdate(
      req.params.id,
      updatedData,
      { returnDocument: 'after' }
    ).populate('categoryId', 'name');

    invalidateGoogleMerchantFeed();
    res.json(subcategory);
  } catch (err) {
    console.error('Error updating subcategory:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
