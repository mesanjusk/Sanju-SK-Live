import { useState } from 'react';
import { Alert, Box, Button, Link, Stack, Typography } from '@mui/material';
import api from '../../api';

const STATE = { draft: 'Not published', published: 'Live', paused: 'Paused' };
const day = (value) => (value ? new Date(value + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;
const Fact = ({ label, children }) => <Box><Typography variant="caption" sx={{ color: 'text.secondary' }}>{label}</Typography><Typography sx={{ overflowWrap: 'anywhere' }}>{children}</Typography></Box>;

// The customer's wedding website on an order: check it, publish it, send the links.
export default function WebsiteLine({ order, line, onSaved }) {
  const site = line.website;
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [links, setLinks] = useState(null);
  const [copied, setCopied] = useState(false);
  if (site.missing) return <Alert severity="warning">This website was deleted.</Alert>;

  const run = async (action) => {
    if (action === 'pause' && !window.confirm('Pause this website? Guests will not be able to open it until you publish it again.')) return;
    setBusy(action); setError(''); setCopied(false);
    try {
      const { data } = await api.post(`/api/workspace/cart-orders/${order.orderUuid}/website`, { cartItemUuid: line.cartItemUuid, action }, { timeout: 20000 });
      if (action === 'links') { setLinks(data); return; }
      setLinks(data.links || null); onSaved(data);
    } catch (err) {
      setError(err.response?.data?.message || 'Not done. Try again.');
    } finally { setBusy(''); }
  };
  // The editor needs the E-Invite session. The tab opens at once, or phones block it.
  const open = async (url) => {
    const tab = window.open('', '_blank');
    setBusy('open'); setError('');
    try {
      await api.post('/api/pdf-studio-auth/invitation/session', {}, { timeout: 15000 });
      if (tab) { tab.opener = null; tab.location.replace(url); } else window.location.assign(url);
    } catch (err) {
      tab?.close();
      setError(err.response?.status === 403 ? 'You need E-Invite access to open this website. Ask the owner to allow it in Users.' : 'The website could not be opened. Try again.');
    } finally { setBusy(''); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(links.message); setCopied(true); } catch { setError('Select the text below to copy it.'); } };
  const mobile = /^\d{10}$/.test(order.customer?.mobile || '') ? order.customer.mobile : '';
  const live = site.state === 'published';
  return (
    <Stack sx={{ gap: 2 }}>
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(3, 1fr)' } }}>
        <Fact label="Website">{STATE[site.state]}</Fact>
        <Fact label="Names">{site.names || 'Not filled in'}</Fact>
        <Fact label="Wedding date">{day(site.date) || 'Not set'}</Fact>
        <Fact label="Venue">{site.venue || 'Not filled in'}</Fact>
        <Fact label="Photos">{site.photos ? `${site.photos} from the customer` : 'None yet'}{!live && site.samplePhotos > 0 && '. Sample photos are removed when you publish.'}</Fact>
        <Fact label="Guest replies">{site.replies.yes + site.replies.maybe + site.replies.no ? `${people(site.replies.people)} coming, ${site.replies.maybe} maybe, ${site.replies.no} not coming` : 'None yet'}</Fact>
      </Box>
      {site.events.length > 0 && <Box>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>Functions</Typography>
        {site.events.map((e, i) => <Typography key={i} variant="body2">{[e.name, day(e.date), e.time, e.venue].filter(Boolean).join(', ')}</Typography>)}
      </Box>}
      {!live && site.problems.length > 0 && <Alert severity="info">{site.problems.join(' ')} Ask the customer, or fill it in yourself with Open and edit.</Alert>}
      {error && <Alert severity="warning">{error}</Alert>}
      <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
        <Button variant="outlined" disabled={Boolean(busy)} onClick={() => open(`${site.editorUrl}?edit=1`)}>Open and edit</Button>
        {live && <Button component="a" href={site.url} target="_blank" rel="noopener noreferrer">See live website</Button>}
        {!live && <Button variant="contained" disabled={Boolean(busy) || site.problems.length > 0} onClick={() => run('publish')}>{busy === 'publish' ? 'Publishing…' : 'Publish'}</Button>}
        {live && <Button disabled={Boolean(busy)} onClick={() => run('links')}>Show links for the customer</Button>}
        {live && <Button color="error" disabled={Boolean(busy)} onClick={() => run('pause')}>Pause</Button>}
      </Stack>
      {links && live && <Alert severity="success" icon={false}>
        <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{links.message}</Typography>
        <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', mt: 1.5 }}>
          {mobile && <Button variant="contained" color="success" component="a" href={`https://wa.me/91${mobile}?text=${encodeURIComponent(links.message)}`} target="_blank" rel="noopener noreferrer">Send on WhatsApp</Button>}
          <Button onClick={copy}>{copied ? 'Copied' : 'Copy message'}</Button>
          <Link component="button" type="button" onClick={() => open('/manage/' + site.invitationId)}>Guest reply list</Link>
        </Stack>
      </Alert>}
    </Stack>
  );
}
