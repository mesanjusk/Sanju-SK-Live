import { useState, useEffect } from 'react';
import {
  Box, Button, TextField, Typography, Paper, CircularProgress,
  Avatar, Alert, Divider, Stepper, Step, StepLabel, StepContent,
} from '@mui/material';
import api from '../../api';
import { Toast } from '../../components/admin/AdminUiKit';

const MAX_MB = 1;

const FIELDS = [
  { key: 'name',           label: 'Business Name',    required: true },
  { key: 'email',          label: 'Email' },
  { key: 'phone',          label: 'Phone' },
  { key: 'whatsappNumber', label: 'WhatsApp Number (with country code e.g. 919876543210)' },
  { key: 'address',        label: 'Address' },
  { key: 'fb',             label: 'Facebook URL' },
  { key: 'insta',          label: 'Instagram URL' },
  { key: 'twitter',        label: 'Twitter URL' },
  { key: 'linkedIn',       label: 'LinkedIn URL' },
  { key: 'youtube',        label: 'YouTube URL' },
];

const WEBHOOK_URL = 'https://sanju-sk-live.onrender.com/api/webhook';

const empty = Object.fromEntries([
  ...FIELDS.map((f) => [f.key, '']),
  ['metaAccessToken', ''], ['metaPhoneNumberId', ''], ['metaWebhookToken', ''], ['metaAppSecret', ''],
]);

export default function ConfiManager() {
  const [confi, setConfi] = useState(null);
  const [form, setForm] = useState(empty);
  const [logo, setLogo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });

  const showToast = (message, severity = 'success') => setToast({ open: true, message, severity });

  useEffect(() => {
    api.get('/api/confi/settings').then((r) => {
      if (r.data?.result) {
        const c = r.data.result;
        setConfi(c);
        setForm({
          name:              c.name            || '',
          email:             c.email           || '',
          phone:             c.phone           || '',
          whatsappNumber:    c.whatsappNumber  || '',
          address:           c.address         || '',
          fb:                c.fb              || '',
          insta:             c.insta           || '',
          twitter:           c.twitter         || '',
          linkedIn:          c.linkedIn        || '',
          youtube:           c.youtube         || '',
          // Saved secrets are never sent back; a blank box keeps them.
          metaAccessToken: '', metaWebhookToken: '', metaAppSecret: '',
          metaPhoneNumberId: c.metaPhoneNumberId || '',
        });
      }
    }).catch(() => showToast('Could not load the settings. Refresh before saving.', 'error'));
  }, []);

  const handleLogoChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > MAX_MB * 1024 * 1024) { showToast(`Logo must be under ${MAX_MB}MB`, 'error'); e.target.value = ''; return; }
    setLogo(file);
  };

  const handleSave = async () => {
    if (!form.name.trim()) { showToast('Business name is required', 'warning'); return; }
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('whatsappProvider', 'official');
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      if (logo) fd.append('logo', logo);

      if (confi?._id) {
        await api.put(`/api/confi/${confi._id}`, fd);
        showToast('Settings saved');
      } else {
        await api.post('/api/confi/add', fd);
        showToast('Settings created');
      }
      const r = await api.get('/api/confi/settings');
      if (r.data?.result) setConfi(r.data.result);
      setForm((p) => ({ ...p, metaAccessToken: '', metaWebhookToken: '', metaAppSecret: '' }));
    } catch { showToast('Save failed', 'error'); }
    finally { setLoading(false); }
  };

  const saved = confi?.savedSecrets || {};
  const savedHint = (key) => (saved[key] ? 'Saved. Leave blank to keep it. ' : '');
  const metaConfigured = !!(saved.metaAccessToken && confi?.metaPhoneNumberId && saved.metaWebhookToken);

  return (
    <Box sx={{ maxWidth: 800, mx: 'auto' }}>
      <Typography variant="h5" fontWeight={600} mb={3}>Settings</Typography>

      {/* Business Info */}
      <Paper elevation={0} variant="outlined" sx={{ p: 3, mb: 3, borderRadius: 3 }}>
        <Typography variant="subtitle1" fontWeight={600} mb={2}>Business Information</Typography>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {FIELDS.map((f) => (
            <TextField key={f.key} label={f.label} size="small" fullWidth required={f.required}
              value={form[f.key]} onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))} />
          ))}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            {confi?.logo && <Avatar src={confi.logo} variant="rounded" sx={{ width: 60, height: 60 }} />}
            <Button variant="outlined" component="label" sx={{ textTransform: 'none' }}>
              {logo ? logo.name : 'Upload Logo (max 1MB)'}
              <input type="file" hidden accept="image/*" onChange={handleLogoChange} />
            </Button>
          </Box>
        </Box>
      </Paper>

      {/* WhatsApp Automation Setup */}
      <Paper elevation={0} variant="outlined" sx={{ p: 3, mb: 3, borderRadius: 3 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
          <Typography variant="subtitle1" fontWeight={600}>WhatsApp Automation (Meta Official API)</Typography>
          {metaConfigured
            ? <Alert severity="success" sx={{ py: 0 }}>Connected</Alert>
            : <Alert severity="warning" sx={{ py: 0 }}>Not configured</Alert>
          }
        </Box>

        

        

        <Divider sx={{ mb: 3 }} />

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <TextField
            label="Phone Number ID"
            size="small"
            fullWidth
            value={form.metaPhoneNumberId}
            onChange={(e) => setForm((p) => ({ ...p, metaPhoneNumberId: e.target.value }))}
            helperText="Meta Business Manager → WhatsApp → API Setup"
          />
          <TextField
            label="Access Token (System User)"
            size="small"
            fullWidth
            type="password"
            value={form.metaAccessToken}
            onChange={(e) => setForm((p) => ({ ...p, metaAccessToken: e.target.value }))}
            helperText={savedHint('metaAccessToken') + 'Generate a permanent system user token — do NOT use the temporary test token'}
          />
          <TextField
            label="Webhook Verify Token"
            size="small"
            fullWidth
            type="password"
            value={form.metaWebhookToken}
            onChange={(e) => setForm((p) => ({ ...p, metaWebhookToken: e.target.value }))}
            helperText={savedHint('metaWebhookToken') + 'Any random secret string you set in Meta webhook configuration'}
          />
          <TextField
            label="App Secret"
            size="small"
            fullWidth
            type="password"
            value={form.metaAppSecret}
            onChange={(e) => setForm((p) => ({ ...p, metaAppSecret: e.target.value }))}
            helperText={savedHint('metaAppSecret') + 'Meta for Developers → your app → App settings → Basic. Used to reject fake WhatsApp messages'}
          />
        </Box>

        
      </Paper>

      <Button variant="contained" size="large" onClick={handleSave} disabled={loading} sx={{ textTransform: 'none', px: 5 }}>
        {loading ? <CircularProgress size={20} color="inherit" /> : 'Save Settings'}
      </Button>

      <Toast open={toast.open} message={toast.message} severity={toast.severity} onClose={() => setToast((t) => ({ ...t, open: false }))} />
    </Box>
  );
}
