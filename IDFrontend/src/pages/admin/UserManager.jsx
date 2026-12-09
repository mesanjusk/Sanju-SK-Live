import { useState, useEffect } from 'react';
import {
  Box, Button, TextField, Typography, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, Paper, IconButton, CircularProgress,
  Dialog, DialogTitle, DialogContent, DialogActions, Chip, Select, MenuItem,
  FormControl, InputLabel, Accordion, AccordionSummary, AccordionDetails,
  FormControlLabel, Switch, Tooltip,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import api from '../../api';
import { ConfirmDialog, Toast } from '../../components/admin/AdminUiKit';

const STAFF_ROLES = ['manager', 'staff', 'sales', 'viewer'];
const ROLES = ['admin', ...STAFF_ROLES];
const ROLE_COLORS = { admin: 'error', manager: 'warning', staff: 'primary', sales: 'info', viewer: 'default' };
const ROLE_LABELS = { admin: 'Administrator', manager: 'Manager', staff: 'Production staff', sales: 'Sales', viewer: 'User (read-only)' };

const ROLE_DEFAULTS = {
  admin:   { canViewDashboard: true, canViewAnalytics: true, canManageProducts: true, canManageOrders: true, canManageCategories: true, canManageBanners: true, canManageLeads: true, canManageUsers: true, canManageSettings: true, canManageWhatsApp: true, canManageWeddingPdfStudio: true, canManageInvitationStudio: true, canReviewCalendarArtwork: true },
  manager: { canViewDashboard: true, canViewAnalytics: true, canManageProducts: true, canManageOrders: true, canManageCategories: true, canManageBanners: true, canManageLeads: true, canManageUsers: false, canManageSettings: false, canManageWhatsApp: true, canManageWeddingPdfStudio: false, canManageInvitationStudio: false, canReviewCalendarArtwork: false },
  staff:   { canViewDashboard: true, canViewAnalytics: false, canManageProducts: false, canManageOrders: true, canManageCategories: false, canManageBanners: false, canManageLeads: false, canManageUsers: false, canManageSettings: false, canManageWhatsApp: false, canManageWeddingPdfStudio: false, canManageInvitationStudio: false, canReviewCalendarArtwork: false },
  sales:   { canViewDashboard: true, canViewAnalytics: true, canManageProducts: false, canManageOrders: false, canManageCategories: false, canManageBanners: false, canManageLeads: true, canManageUsers: false, canManageSettings: false, canManageWhatsApp: false, canManageWeddingPdfStudio: false, canManageInvitationStudio: false, canReviewCalendarArtwork: false },
  viewer:  { canViewDashboard: true, canViewAnalytics: true, canManageProducts: false, canManageOrders: false, canManageCategories: false, canManageBanners: false, canManageLeads: false, canManageUsers: false, canManageSettings: false, canManageWhatsApp: false, canManageWeddingPdfStudio: false, canManageInvitationStudio: false, canReviewCalendarArtwork: false },
};

const STUDIO_PERMISSIONS = ['canManageWeddingPdfStudio', 'canManageInvitationStudio', 'canReviewCalendarArtwork'];
const PERMISSION_LABELS = {
  canReviewCalendarArtwork: 'Calendar: review default artwork readiness (read-only)',
  canManageWeddingPdfStudio: 'Wedding PDFs: manage and publish templates',
  canManageInvitationStudio: 'E-Invite: manage and publish website themes',
  canViewDashboard:    'View Dashboard',
  canViewAnalytics:    'View Analytics',
  canManageProducts:   'Manage Products',
  canManageOrders:     'Manage Orders & Production',
  canManageCategories: 'Manage Categories',
  canManageBanners:    'Manage Banners',
  canManageLeads:      'Manage Leads',
  canManageUsers:      'View staff accounts',
  canManageSettings:   'Manage Settings',
  canManageWhatsApp:   'Manage WhatsApp Bot',
};

const emptyForm = (role) => ({
  User_name: '', Password: '', Mobile_number: '', role, permissions: { ...ROLE_DEFAULTS[role] },
});

export default function UserManager() {
  const [accounts, setAccounts] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(() => emptyForm('viewer'));
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editId, setEditId] = useState(null);
  const [confirm, setConfirm] = useState({ open: false, id: null });
  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });

  const showToast = (message, severity = 'success') => setToast({ open: true, message, severity });

  const fetchUsers = async () => {
    try {
      const { data } = await api.get('/api/users/GetUserList');
      setAccounts(data);
      setLoadError('');
    } catch (error) {
      setLoadError(error.response?.data?.message || 'Could not load users.');
    }
  };
  useEffect(() => { fetchUsers(); }, []);

  const users = accounts?.result || [];
  const canManage = accounts?.canManageAccounts === true && !loadError;
  const isCurrentUser = (id) => id === accounts?.currentUserId;
  const currentMobile = users.find((user) => user._id === editId)?.Mobile_number;
  const mobileChanged = !editId || String(form.Mobile_number) !== String(currentMobile ?? '');
  const addingAdmin = !editId && form.role === 'admin';
  const dialogTitle = editId ? 'Edit account' : addingAdmin ? 'Add administrator' : 'Add user';

  const handleRoleChange = (role) => {
    setForm((p) => ({ ...p, role, permissions: { ...ROLE_DEFAULTS[role] } }));
  };

  const togglePermission = (key) => {
    setForm((p) => ({ ...p, permissions: { ...p.permissions, [key]: !p.permissions[key] } }));
  };

  const openAdd = (role) => {
    setForm(emptyForm(role));
    setEditId(null);
    setDialogOpen(true);
  };
  const openEdit = (u) => {
    setForm({
      User_name: u.User_name || '',
      Password: '',
      Mobile_number: u.Mobile_number || '',
      role: u.role || 'admin',
      permissions: { ...ROLE_DEFAULTS[u.role || 'admin'], ...(u.permissions || {}) },
    });
    setEditId(u._id);
    setDialogOpen(true);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    try {
      if (editId) {
        await api.put(`/api/users/updateUser/${editId}`, form);
        showToast('Account updated');
      } else {
        const { data } = await api.post('/api/users/addUser', form);
        if (data === 'exist') {
          showToast('Mobile number is already registered.', 'warning');
          return;
        }
        if (data !== 'notexist') {
          showToast('Could not create the account.', 'error');
          return;
        }
        showToast(addingAdmin ? 'Administrator created' : 'User created');
      }
      setDialogOpen(false);
      await fetchUsers();
    } catch (error) {
      showToast(error.response?.data?.message || 'Could not save the account.', 'error');
    }
    finally { setLoading(false); }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/api/users/${confirm.id}`);
      setConfirm({ open: false, id: null });
      await fetchUsers();
      showToast('User deleted');
    } catch (error) {
      showToast(error.response?.data?.message || 'Could not delete the account.', 'error');
    }
  };

  return (
    <Box sx={{ maxWidth: 900, mx: 'auto' }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h5" fontWeight={600}>User accounts</Typography>
        {canManage && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            <Button variant="outlined" onClick={() => openAdd('admin')} sx={{ textTransform: 'none' }}>Add administrator</Button>
            <Button variant="contained" onClick={() => openAdd('staff')} sx={{ textTransform: 'none' }}>Add team member</Button>
          </Box>
        )}
      </Box>

      <TableContainer component={Paper} elevation={0} variant="outlined" sx={{ borderRadius: 3 }}>
        <Table size="small">
          <TableHead sx={{ bgcolor: 'primary.light' }}>
            <TableRow>
              <TableCell sx={{ fontWeight: 600 }}>Username</TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Mobile</TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Role</TableCell>
              <TableCell sx={{ fontWeight: 600 }}>Permissions</TableCell>
              {canManage && <TableCell sx={{ fontWeight: 600 }} align="right">Actions</TableCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u._id} hover>
                <TableCell>
                  {u.User_name}
                  {isCurrentUser(u._id) && <Chip label="You" size="small" color="primary" sx={{ ml: 1 }} />}
                </TableCell>
                <TableCell>{u.Mobile_number || '—'}</TableCell>
                <TableCell>
                  <Chip label={ROLE_LABELS[u.role || 'admin'] || u.role} size="small" color={ROLE_COLORS[u.role] || 'default'} />
                </TableCell>
                <TableCell>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                    {Object.entries(u.permissions || {}).filter(([, v]) => v).map(([k]) => (
                      <Tooltip key={k} title={PERMISSION_LABELS[k] || k}>
                        <Chip label={PERMISSION_LABELS[k] || k} size="small" variant="outlined" sx={{ fontSize: 10 }} />
                      </Tooltip>
                    ))}
                  </Box>
                </TableCell>
                {canManage && (
                  <TableCell align="right">
                    <IconButton size="small" color="primary" aria-label={`Edit ${u.User_name}`} onClick={() => openEdit(u)}>
                      <EditIcon fontSize="small" />
                    </IconButton>
                    <IconButton size="small" color="error" aria-label={`Delete ${u.User_name}`} disabled={isCurrentUser(u._id)}
                      onClick={() => setConfirm({ open: true, id: u._id })}><DeleteIcon fontSize="small" /></IconButton>
                  </TableCell>
                )}
              </TableRow>
            ))}
            {users.length === 0 && (
              <TableRow>
                <TableCell colSpan={canManage ? 5 : 4} align="center" sx={{ py: 4, color: loadError ? 'error.main' : 'text.secondary' }}>
                  {loadError || (accounts ? 'No users found' : 'Loading users…')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={dialogOpen} onClose={() => !loading && setDialogOpen(false)} maxWidth="sm" fullWidth
        aria-labelledby="account-dialog-title">
        <Box component="form" onSubmit={handleSave}>
          <DialogTitle id="account-dialog-title">{dialogTitle}</DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px' }}>
            <TextField label="Username" size="small" required fullWidth autoComplete="off" value={form.User_name}
              slotProps={{ htmlInput: { maxLength: 150 } }}
              onChange={(e) => setForm({ ...form, User_name: e.target.value })} />
            <TextField label={editId ? 'New password' : 'Password'} type="password" autoComplete="new-password"
              size="small" fullWidth required={!editId} value={form.Password}
              helperText={editId ? 'Leave blank to keep the current password.' : 'Use at least 12 characters.'}
              slotProps={{ htmlInput: { minLength: 12, maxLength: 512 } }}
              onChange={(e) => setForm({ ...form, Password: e.target.value })} />
            <TextField label="Mobile number" size="small" fullWidth required={mobileChanged} value={form.Mobile_number}
              slotProps={{ htmlInput: { inputMode: 'numeric', pattern: mobileChanged ? '[0-9]{7,15}' : undefined } }}
              onChange={(e) => setForm({ ...form, Mobile_number: e.target.value })} />

            {!addingAdmin && (
              <FormControl size="small" fullWidth disabled={isCurrentUser(editId)}>
                <InputLabel id="account-role-label">Role</InputLabel>
                <Select value={form.role} label="Role" labelId="account-role-label"
                  onChange={(e) => handleRoleChange(e.target.value)}>
                  {(editId ? ROLES : STAFF_ROLES).map((role) => (
                    <MenuItem key={role} value={role}>{ROLE_LABELS[role]}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}
            {form.role === 'admin' ? (
              <Typography variant="body2" color="text.secondary">
                Administrators have full access, including the ability to create and manage accounts.
              </Typography>
            ) : (
              <Accordion elevation={0} variant="outlined" sx={{ borderRadius: '8px !important' }}>
                <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                  <Typography variant="body2" fontWeight={600}>Custom permissions</Typography>
                </AccordionSummary>
                <AccordionDetails>
                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 0.5 }}>
                    {Object.entries(PERMISSION_LABELS).filter(([key]) =>
                      !STUDIO_PERMISSIONS.includes(key) || ['manager', 'staff'].includes(form.role)
                    ).map(([key, label]) => (
                      <FormControlLabel key={key}
                        control={<Switch size="small" checked={!!form.permissions[key]} onChange={() => togglePermission(key)} />}
                        label={<Typography variant="caption">{label}</Typography>}
                        sx={{ m: 0 }}
                      />
                    ))}
                  </Box>
                </AccordionDetails>
              </Accordion>
            )}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setDialogOpen(false)} color="inherit" disabled={loading}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={loading} sx={{ textTransform: 'none' }}>
              {loading ? <CircularProgress size={18} color="inherit" /> : (editId ? 'Save changes' : 'Create account')}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <ConfirmDialog open={confirm.open} title="Delete User" message="Are you sure you want to delete this user?" onConfirm={handleDelete} onCancel={() => setConfirm({ open: false, id: null })} />
      <Toast open={toast.open} message={toast.message} severity={toast.severity} onClose={() => setToast((t) => ({ ...t, open: false }))} />
    </Box>
  );
}
