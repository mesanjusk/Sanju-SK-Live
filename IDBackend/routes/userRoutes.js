import express from 'express';
import Users, { checkUserPassword, hashUserPassword } from '../models/User.js';
import { v4 as uuid } from 'uuid';
import { generateToken, verifyToken } from '../utils/authMiddleware.js';
import { canAccessAccounts, parseAccount, permissionsFor } from '../utils/userAccounts.js';

const router = express.Router();

router.post('/login', async (req, res) => {
  const { User_name, Password } = req.body ?? {};
  if (typeof User_name !== 'string' || !User_name.trim() || User_name.length > 150 ||
      typeof Password !== 'string' || !Password || Password.length > 512) {
    return res.status(400).json({ status: 'invalid', message: 'Enter a valid username and password.' });
  }
  try {
    const user = await Users.findOne({ User_name }).lean();
    if (!user) return res.json({ status: 'notexist' });
    if (!checkUserPassword(Password,user.Password)) return res.json({ status: 'invalid', message: 'Invalid credentials.' });
    if (!user.Password.startsWith('scrypt$')) {
      await Users.updateOne({ _id: user._id, Password: user.Password }, { $set: { Password: hashUserPassword(Password) } });
    }

    const role = user.role || 'admin';
    const permissions = permissionsFor(role, user.permissions);
    const token = generateToken({ id: user._id, username: user.User_name, role, permissions });
    res.json({
      status: 'exist',
      token,
      role,
      permissions,
      userGroup: user.User_group,
      userMobile: user.Mobile_number,
    });
  } catch (e) {
    console.error('Error during login:', e);
    res.json({ status: 'fail' });
  }
});

// Every signed-in account may obtain its own current server-authoritative session.
router.get('/session', verifyToken, (req,res)=>{
  res.set('Cache-Control','private, no-store');
  res.json({id:String(req.user.id),name:req.user.username,role:req.user.role,permissions:req.user.permissions});
});

router.use(verifyToken, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!canAccessAccounts(req.user, req.method)) {
    return res.status(403).json({ message: 'You do not have permission to manage these accounts.' });
  }
  next();
});

async function usernameExists(username, exceptId) {
  const escaped = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = { User_name: new RegExp('^' + escaped + '$', 'i') };
  if (exceptId) filter._id = { $ne: exceptId };
  return Users.exists(filter);
}

function accountError(res, error) {
  if (error?.code === 11000) {
    const message = error.keyPattern?.usernameKey
      ? 'Username is already in use.'
      : 'Mobile number is already registered.';
    return res.status(409).json({ success: false, message });
  }
  return res.status(503).json({ success: false, message: 'Could not save the account. Try again.' });
}

router.post('/addUser', async (req, res) => {
  let account;
  try {
    account = parseAccount(req.body);
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
  try {
    if (await usernameExists(account.User_name)) {
      return res.status(409).json({ success: false, message: 'Username is already in use.' });
    }
    if (await Users.exists({ Mobile_number: account.Mobile_number })) return res.json('exist');

    await Users.create({
      ...account,
      usernameKey: account.User_name.toLowerCase(),
      Password: hashUserPassword(account.Password),
      User_uuid: uuid(),
    });
    return res.json('notexist');
  } catch (error) {
    return accountError(res, error);
  }
});

router.get('/GetUserList', async (req, res) => {
  try {
    const data = await Users.find({}).select('-Password');
    res.json({
      success: true,
      result: data.filter(account => account.User_name),
      canManageAccounts: req.user.role === 'admin',
      currentUserId: req.user.id,
    });
  } catch {
    res.status(503).json({ success: false, message: 'Could not load the account list.' });
  }
});

router.put('/updateUser/:id', async (req, res) => {
  try {
    const current = await Users.findById(req.params.id).select('-Password').lean();
    if (!current) return res.status(404).json({ success: false, message: 'User not found' });
    let account;
    try {
      account = parseAccount(req.body, current);
    } catch (error) {
      return res.status(400).json({ success: false, message: error.message });
    }
    if (String(current._id) === String(req.user.id) && account.role !== req.user.role) {
      return res.status(409).json({ success: false, message: 'You cannot change your own administrator role.' });
    }
    const { Password, ...updates } = account;
    if (updates.User_name !== current.User_name) {
      if (await usernameExists(updates.User_name, current._id)) {
        return res.status(409).json({ success: false, message: 'Username is already in use.' });
      }
      updates.usernameKey = updates.User_name.toLowerCase();
    }
    if (Password) updates.Password = hashUserPassword(Password);
    const user = await Users.findByIdAndUpdate(current._id, updates, { new: true, runValidators: true }).select('-Password');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.json({ success: true, result: user });
  } catch (error) {
    return accountError(res, error);
  }
});

router.get('/:id', async (req, res) => {
  try {
    const user = await Users.findById(req.params.id).select('-Password');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    res.status(200).json({ success: true, result: user });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching user', error: error.message });
  }
});

router.get('/getUserByName/:username', async (req, res) => {
  try {
    const user = await Users.findOne({ User_name: req.params.username }).select('-Password');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    res.status(200).json({ success: true, result: user });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching user', error: error.message });
  }
});

async function deleteAccount(req, res, filter) {
  try {
    const account = await Users.findOne(filter).select('_id').lean();
    if (!account) return res.status(404).json({ success: false, message: 'User not found' });
    if (String(account._id) === String(req.user.id)) {
      return res.status(409).json({ success: false, message: 'You cannot delete your own account.' });
    }
    const result = await Users.deleteOne({ _id: account._id });
    if (!result.deletedCount) return res.status(404).json({ success: false, message: 'User not found' });
    return res.json({ success: true, message: 'User deleted successfully' });
  } catch {
    return res.status(503).json({ success: false, message: 'Could not delete the account.' });
  }
}

router.delete('/DeleteUser/:userUuid', (req, res) => deleteAccount(req, res, { User_uuid: req.params.userUuid }));
router.delete('/:id', (req, res) => deleteAccount(req, res, { _id: req.params.id }));

export default router;
