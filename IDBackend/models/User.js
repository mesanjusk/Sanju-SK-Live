import {randomUUID,randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import mongoose from 'mongoose';
import { webModelCollection } from '../utils/webCollections.js';
import { ROLE_DEFAULTS } from '../utils/userAccounts.js';

const permissionsSchema = new mongoose.Schema({
  canViewDashboard:    { type: Boolean, default: true },
  canViewAnalytics:    { type: Boolean, default: true },
  canManageOrders:     { type: Boolean },
  canManageProducts:   { type: Boolean, default: false },
  canManageCategories: { type: Boolean, default: false },
  canManageBanners:    { type: Boolean, default: false },
  canManageLeads:      { type: Boolean, default: false },
  canManageUsers:      { type: Boolean, default: false },
  canManageSettings:   { type: Boolean, default: false },
  canManageWhatsApp:   { type: Boolean, default: false },
  canManageWeddingPdfStudio: { type: Boolean },
  canManageInvitationStudio: { type: Boolean },
  canReviewCalendarArtwork: { type: Boolean },
}, { _id: false });

const UsersSchema = new mongoose.Schema({
  User_uuid:     { type: String, default: randomUUID, immutable: true },
  User_name:     { type: String, required: true },
  usernameKey:   { type: String, unique: true, sparse: true, select: false },
  Password:      { type: String, required: true },
  Mobile_number: { type: Number, required: true, unique: true },
  role:          { type: String, enum: ['admin', 'manager', 'designer', 'production', 'staff', 'sales', 'accounts', 'viewer'], default: 'viewer' },
  // Granular platform permissions added to / removed from the role (platform/permissions.js).
  grants:        { type: [String], default: undefined },
  denies:        { type: [String], default: undefined },
  isActive:      { type: Boolean },
  permissions:   { type: permissionsSchema, default: () => ({ ...ROLE_DEFAULTS.viewer }) },
});

export function hashUserPassword(value) {
  const salt=randomBytes(16).toString('hex');
  const digest=scryptSync(String(value),salt,64).toString('hex');
  return 'scrypt$'+salt+'$'+digest;
}
export function checkUserPassword(entered,stored) {
  if(typeof entered!=='string'||typeof stored!=='string')return false;
  if(stored.startsWith('scrypt$')){
    const [,salt,hash]=stored.split('$');
    if(!salt||!/^[a-f0-9]{128}$/i.test(hash||''))return false;
    const expected=Buffer.from(hash,'hex'),actual=scryptSync(entered,salt,64);
    return timingSafeEqual(expected,actual);
  }
  // One-time migration of existing legacy passwords.
  const enteredBuffer=Buffer.from(entered),storedBuffer=Buffer.from(stored);
  return enteredBuffer.length===storedBuffer.length && timingSafeEqual(enteredBuffer,storedBuffer);
}
UsersSchema.index({User_uuid:1},{unique:true,sparse:true});
UsersSchema.pre('save', function (next) {
  if(this.isModified('Password') && !this.Password.startsWith('scrypt$')){
    this.Password=hashUserPassword(this.Password);
  }
  if (this.isModified('role') && !this.isModified('permissions')) {
    this.permissions = { ...ROLE_DEFAULTS[this.role] };
  }
  next();
});

export { ROLE_DEFAULTS };
export default mongoose.model('Users', UsersSchema, webModelCollection('Users'));
