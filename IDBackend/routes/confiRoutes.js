import express from 'express';
import axios from 'axios';
import multer from 'multer';
import { CloudinaryStorage } from '../utils/cloudinaryStorage.js';
import cloudinary from '../utils/cloudinary.js';
import Confi from '../models/Confi.js';
import { adminSettings, publicSettings, submittedSecrets } from '../utils/siteSettings.js';

const router = express.Router();

const storage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: 'sk-config',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
    transformation: [{ width: 300, height: 300, crop: 'limit' }],
  },
});

const upload = multer({ storage });

// Fetch the actual WhatsApp display phone number from Meta Graph API and cache it
const syncMetaPhone = async (confi) => {
  if (!confi?.metaPhoneNumberId || !confi?.metaAccessToken) return;
  try {
    const version = process.env.WHATSAPP_API_VERSION || 'v19.0';
    const { data } = await axios.get(
      `https://graph.facebook.com/${version}/${confi.metaPhoneNumberId}`,
      {
        params: { fields: 'display_phone_number,verified_name' },
        headers: { Authorization: `Bearer ${confi.metaAccessToken}` },
        timeout: 8000,
      }
    );
    if (data?.display_phone_number) {
      const stripped = data.display_phone_number.replace(/\D/g, '');
      await Confi.findByIdAndUpdate(confi._id, { metaDisplayPhone: stripped });
      return stripped;
    }
  } catch (err) {
    console.error('[confi] meta phone fetch error:', err?.response?.data?.error?.message || err.message);
  }
};

/** The number every wa.me link uses: the connected WhatsApp number, else the one typed in Settings. */
let numberCache = { at: 0, value: '' };
export async function effectiveWhatsappNumber() {
  if (Date.now() - numberCache.at < 60_000) return numberCache.value;
  const confi = await Confi.findOne().sort({ createdAt: -1 }).lean();
  const digits = confi?.metaDisplayPhone || (confi && await syncMetaPhone(confi)) || String(confi?.whatsappNumber || confi?.phone || '').replace(/\D/g, '');
  numberCache = { at: Date.now(), value: digits.length === 10 ? '91' + digits : digits };
  return numberCache.value;
}

// GET /api/confi/effective-wa-number — returns the phone number to use for wa.me links
router.get('/effective-wa-number', async (_req, res) => {
  try {
    const phone = await effectiveWhatsappNumber();
    res.json({ success: Boolean(phone), phone });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/add', upload.single('logo'), async (req, res) => {
  try {
    const { name, email, phone, whatsappNumber, address, fb, insta, twitter, linkedIn, youtube,
            metaPhoneNumberId } = req.body;
    const logo = req.file ? req.file.path : '';
    const confi = new Confi({
      name, email, phone, whatsappNumber, address, fb, insta, twitter, linkedIn, youtube, logo,
      whatsappProvider: 'official', metaPhoneNumberId, ...submittedSecrets(req.body),
    });
    await confi.save();
    // Sync Meta phone in background
    syncMetaPhone(confi).catch(() => {});
    res.status(201).json({ success: true, result: adminSettings(confi) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/GetConfiList', async (req, res) => {
  try {
    const data = await Confi.find().sort({ createdAt: -1 });
    res.json({ success: true, result: data.map(publicSettings) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Signed-in Settings screen only (guarded in app.js).
router.get('/settings', async (req, res) => {
  try {
    const confi = await Confi.findOne().sort({ createdAt: -1 });
    res.set('Cache-Control', 'private, no-store');
    res.json({ success: true, result: confi ? adminSettings(confi) : null });
  } catch {
    res.status(500).json({ success: false, message: 'Could not load the settings.' });
  }
});

router.put('/:id', upload.single('logo'), async (req, res) => {
  numberCache.at = 0;
  try {
    const { name, email, phone, whatsappNumber, address, fb, insta, twitter, linkedIn, youtube,
            metaPhoneNumberId } = req.body;
    const update = {
      name, email, phone, whatsappNumber, address, fb, insta, twitter, linkedIn, youtube,
      whatsappProvider: 'official', metaPhoneNumberId, ...submittedSecrets(req.body),
      metaDisplayPhone: '', // reset cached phone so it re-fetches on next request
    };
    if (req.file) update.logo = req.file.path;
    const confi = await Confi.findByIdAndUpdate(req.params.id, update, { returnDocument: 'after' });
    if (!confi) return res.status(404).json({ success: false, message: 'Settings not found.' });
    // Re-sync Meta phone in background
    syncMetaPhone(confi).catch(() => {});
    res.json({ success: true, result: adminSettings(confi) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    await Confi.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
