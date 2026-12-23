// routes/categoryRoutes.js
import express from 'express';
import multer from 'multer';
import { CloudinaryStorage } from '../utils/cloudinaryStorage.js';
import cloudinary from '../utils/cloudinary.js';
import Category from '../models/Category.js';
import {invalidateGoogleMerchantFeed} from '../utils/googleMerchantCache.js';

const router = express.Router();

// Cloudinary Storage for multer
const storage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: 'categories',
    allowed_formats: ['jpg', 'png', 'jpeg', 'webp'],
    transformation: [{ width: 500, height: 500, crop: 'limit' }],
  },
});

const upload = multer({ storage });

// POST /api/categories - Upload category with image
router.post('/', upload.single('image'), async (req, res) => {
  try {
    const { name } = req.body;
    const file = req.file;

    if (!name || !file) {
      return res.status(400).json({ message: 'Name and image are required.' });
    }

    const imageUrl = file.path;

    const category = new Category({ name, imageUrl });
    await category.save();

    invalidateGoogleMerchantFeed();
    res.status(201).json(category);
  } catch (err) {
    console.error('Error uploading category:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// GET /api/categories - Fetch all categories
router.get('/', async (req, res) => {
  try {
    const categories = await Category.find();
    res.json(categories);
  } catch (err) {
    console.error('Error fetching categories:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE /api/categories/:id - Delete a category
router.delete('/:id', async (req, res) => {
  try {
    await Category.findByIdAndDelete(req.params.id);
    invalidateGoogleMerchantFeed();
    res.json({ message: 'Category deleted' });
  } catch (err) {
    console.error('Error deleting category:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/categories/:id - Update category name and optionally image
router.put('/:id', upload.single('image'), async (req, res) => {
  try {
    const { name } = req.body;
    const updatedData = {};
    if (name) updatedData.name = name;
    if (req.file) updatedData.imageUrl = req.file.path;
    const category = await Category.findByIdAndUpdate(
      req.params.id,
      updatedData,
      { returnDocument: 'after' }
    );
    invalidateGoogleMerchantFeed();
    res.json(category);
  } catch (err) {
    console.error('Error updating category:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
