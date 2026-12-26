import { useEffect, useState } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import api from '../../../api';
import { PageContainer } from '../../../components/admin/AdminUiKit';
import { BASE, Field, Loading, errorText, fromPaise, toPaise, useLoad, when } from './kit';

const Part = ({ title, help, children, open }) => <Accordion defaultExpanded={open} disableGutters variant="outlined"><AccordionSummary expandIcon={<span aria-hidden="true">▾</span>}><Typography fontWeight={600}>{title}</Typography></AccordionSummary><AccordionDetails><Stack sx={{ gap: 2 }}>{help && <Typography color="text.secondary">{help}</Typography>}{children}</Stack></AccordionDetails></Accordion>;
const Row = ({ children }) => <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', alignItems: 'start' }}>{children}</Box>;
const Toggle = ({ label, value, onChange }) => <FormControlLabel control={<Switch checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />} label={label} />;
const Pick = ({ label, value, onChange, options }) => <TextField select size="small" fullWidth label={label} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}</TextField>;

/** A list staff can add to, reorder and shorten. */
function Rows({ value, onChange, blank, add, children, max = 40 }) {
  const set = (i, change) => onChange(value.map((x, n) => (n === i ? { ...x, ...change } : x)));
  const move = (i, by) => { const next = [...value], [x] = next.splice(i, 1); next.splice(i + by, 0, x); onChange(next); };
  return <Stack sx={{ gap: 2 }}>{value.map((x, i) => <Box key={i} sx={{ borderLeft: '3px solid', borderColor: 'divider', pl: 2 }}><Stack sx={{ gap: 1.5 }}>{children(x, (change) => set(i, change))}</Stack><Stack direction="row"><Button size="small" disabled={i === 0} onClick={() => move(i, -1)}>Move up</Button><Button size="small" disabled={i === value.length - 1} onClick={() => move(i, 1)}>Move down</Button><Button size="small" color="error" onClick={() => onChange(value.filter((_, n) => n !== i))}>Remove</Button></Stack></Box>)}{value.length < max && <Box><Button variant="outlined" onClick={() => onChange([...value, blank])}>{add}</Button></Box>}</Stack>;
}
/** Money typed in rupees and kept as text until saving, so half-typed numbers are not lost. */
const Rupees = ({ label, value, onChange, ...p }) => { const [t, setT] = useState(fromPaise(value)); const bad = Number.isNaN(toPaise(t)); return <Field label={label} value={t} error={bad} onChange={(v) => { setT(v); const n = toPaise(v); if (!Number.isNaN(n)) onChange(n); }} slotProps={{ htmlInput: { inputMode: 'decimal' } }} {...p} />; };
const lines = (t) => t.split('\n').map((x) => x.trim()).filter(Boolean);

/** Counts repeated and broken records. Nothing is changed. */
function DataCheck() {
  const [state, setState] = useState({}), run = async () => { setState({ busy: true }); try { setState({ data: (await api.get(BASE + '/data-check')).data }); } catch (e) { setState({ error: errorText(e) }); } };
  const { busy, data, error } = state, found = data?.checks.filter((c) => c.count) || [];
  return <Part title="Data check" help="Looks for repeated and broken records. It only counts them; nothing is changed.">
    <Box><Button variant="outlined" onClick={run} disabled={busy}>{busy ? 'Checking…' : 'Check now'}</Button></Box>
    {error && <Alert severity="warning">{error}</Alert>}
    {data && <Alert severity={found.length ? 'info' : 'success'}>{found.length ? `${found.length} of ${data.checks.length} checks need a look.` : `All ${data.checks.length} checks are clear.`}</Alert>}
    {found.map((c) => <Box key={c.key}><Typography fontWeight={600}>{c.label}: {c.count}</Typography><Typography variant="body2" color="text.secondary">{c.advice}</Typography>{c.examples.length > 0 && <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{c.examples.join(', ')}</Typography>}</Box>)}
  </Part>;
}

export default function StoreSettings() {
  const s = useLoad(() => api.get(BASE + '/settings'), 'settings'), [f, setF] = useState(null), [start, setStart] = useState(''), [busy, setBusy] = useState(false), [note, setNote] = useState(null), [history, setHistory] = useState(false), [version, setVersion] = useState(0);
  useEffect(() => { if (s.data) { setF(s.data.settings); setStart(JSON.stringify(s.data.settings)); setVersion((n) => n + 1); } }, [s.data]);
  const dirty = Boolean(f) && JSON.stringify(f) !== start;
  useEffect(() => { if (!dirty) return undefined; const warn = (e) => { e.preventDefault(); }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [dirty]);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v })), put = (k, change) => setF((x) => ({ ...x, [k]: { ...x[k], ...change } }));
  const save = async () => { setBusy(true); setNote(null); const { revision, ...settings } = f; try { await api.put(BASE + '/settings', { settings, revision }); setNote({ ok: true, text: 'Saved. The website updates within a minute.' }); await s.reload(); } catch (e) { setNote({ text: errorText(e) }); } setBusy(false); };
  return (
    <PageContainer title="Shop settings" breadcrumb={['Workspace', 'Shop tools']} actions={<Stack direction="row" sx={{ gap: 1 }}><Button onClick={() => setHistory(true)}>Earlier versions</Button><Button component="a" href="/shop/wedding-cards" target="_blank">Open the pages</Button></Stack>}>
      <Loading state={s}>{f && <Stack key={version} sx={{ gap: 2, pb: 10 }}>
        <div>
          <Part title="WhatsApp number" help="Used on the newer shop pages. Leave empty to use the number in Settings."><Field label="Number with country code" sx={{ maxWidth: 320 }} value={f.whatsapp} onChange={set('whatsapp')} /></Part>
          <Part title="What to show">
            <Toggle label="Hold back prices that look wrong until someone decides (customers see “Ask for price”)" value={f.policy.holdSuspiciousPrices} onChange={(v) => put('policy', { holdSuspiciousPrices: v })} />
            <Toggle label="Show products that have no photo yet" value={f.policy.showWithoutPhoto} onChange={(v) => put('policy', { showWithoutPhoto: v })} />
            <Toggle label="Show a product only after someone has published it in the shop catalogue" value={f.policy.requireApproval} onChange={(v) => put('policy', { requireApproval: v })} />
            {f.policy.requireApproval && <Alert severity="warning">Products nobody has published yet disappear from the website when you save.</Alert>}
          </Part>
          <Part title="Wedding websites" help="Add, change and delete the designs in E-Invite. Here you choose if the shop shows them, and the price. Leave the price empty to show “Free”.">
            <Toggle label="Show wedding websites in the shop" value={f.websites.show} onChange={(show) => put('websites', { show })} />
            <Box sx={{ maxWidth: 320 }}><Rupees label="Price for one website (₹)" value={f.websites.pricePaise} onChange={(pricePaise) => put('websites', { pricePaise })} /></Box>
          </Part>
          <Part title="Category names" help="MIS groups keep their names in MIS. Here you choose what customers see. Two groups with the same name are shown together.">
            {s.data.misCategories.map((c) => { const v = f.categories[c.id] || { name: '', hidden: false }; const put2 = (ch) => set('categories')({ ...f.categories, [c.id]: { ...v, ...ch } }); return <Row key={c.id}><Typography sx={{ pt: 1 }}>{c.name} ({c.count})</Typography><Field label="Name for customers" max={50} value={v.name} onChange={(name) => put2({ name })} placeholder={c.shownAs} slotProps={{ inputLabel: { shrink: true } }} /><Toggle label="Hide" value={v.hidden} onChange={(hidden) => put2({ hidden })} /></Row>; })}
          </Part>
          <Part title="Extras customers can add" help="Shown in the estimate on product pages. Leave the price empty to show “We will quote”. MIS already prices the card, design, printing and packing.">
            <Rows value={f.charges} onChange={set('charges')} blank={{ id: '', label: '', type: 'per_piece', rate: null, minQty: 1, appliesTo: 'wedding', active: true }} add="Add an extra">{(x, c) => <><Row><Field label="Name" max={60} value={x.label} onChange={(label) => c({ label })} /><Pick label="Charged" value={x.type} onChange={(type) => c({ type, rate: null })} options={[['per_piece', 'For each piece'], ['per_100', 'For each 100'], ['flat', 'Once per order'], ['percent', 'Percent of the base price']]} /><Rupees key={x.type} label={x.type === 'percent' ? 'Percent' : 'Price (₹)'} value={x.rate} onChange={(rate) => c({ rate })} /><Field label="From quantity" type="number" value={x.minQty} onChange={(minQty) => c({ minQty })} /><Pick label="For" value={x.appliesTo} onChange={(appliesTo) => c({ appliesTo })} options={[['wedding', 'Wedding cards'], ['all', 'All products']]} /></Row><Toggle label="Offer this" value={x.active} onChange={(active) => c({ active })} /></>}</Rows></Part>
          <Part title="Delivery options"><Rows value={f.delivery} onChange={set('delivery')} blank={{ id: '', label: '', pricePaise: null, note: '' }} add="Add delivery option" max={10}>{(x, c) => <Row><Field label="Name" value={x.label} onChange={(label) => c({ label })} /><Rupees label="Charge (₹), empty to quote" value={x.pricePaise} onChange={(pricePaise) => c({ pricePaise })} /><Field label="Note" value={x.note} onChange={(v) => c({ note: v })} /></Row>}</Rows></Part>
          <Part title="Discounts and tax" help="Only the best matching discount is used. Discounts do not add up.">
            <Rows value={f.discounts} onChange={set('discounts')} blank={{ id: '', label: '', type: 'percent', value: 0, minQty: 1, validUntil: '', active: false }} add="Add a discount" max={20}>{(x, c) => <><Row><Field label="Name" value={x.label} onChange={(label) => c({ label })} /><Pick label="Kind" value={x.type} onChange={(type) => c({ type, value: 0 })} options={[['percent', 'Percent'], ['flat', 'Fixed amount']]} /><Rupees key={x.type} label={x.type === 'percent' ? 'Percent off' : 'Amount off (₹)'} value={x.value || null} onChange={(v) => c({ value: v || 0 })} /><Field label="From quantity" type="number" value={x.minQty} onChange={(minQty) => c({ minQty })} /><Field label="Last day" type="date" value={x.validUntil} onChange={(validUntil) => c({ validUntil })} /></Row><Toggle label="Active" value={x.active} onChange={(active) => c({ active })} /></>}</Rows>
            <Row><Toggle label="Add tax to estimates" value={f.tax.enabled} onChange={(enabled) => put('tax', { enabled })} /><Field label="Tax name" value={f.tax.label} onChange={(label) => put('tax', { label })} /><Rupees label="Rate (%)" value={f.tax.basisPoints || null} onChange={(v) => put('tax', { basisPoints: v || 0 })} /></Row></Part>
          <Part title="Wedding packages" help="A price here is shown as “From …”. Leave it empty for “Price on quotation”."><Rows value={f.packages} onChange={set('packages')} blank={{ id: '', name: '', includes: [], addons: s.data.addons, pricePaise: null, priceNote: '', active: true }} add="Add a package" max={20}>{(x, c) => <><Row><Field label="Name" value={x.name} onChange={(name) => c({ name })} /><Rupees label="Starting price (₹)" value={x.pricePaise} onChange={(pricePaise) => c({ pricePaise })} /><Field label="What the price covers" value={x.priceNote} onChange={(priceNote) => c({ priceNote })} placeholder="for 100 sets" /></Row><Row><Field label="Includes, one per line" multiline minRows={3} value={x._i ?? x.includes.join('\n')} onChange={(t) => c({ _i: t, includes: lines(t) })} /><Field label="Can be added, one per line" multiline minRows={3} value={x._a ?? x.addons.join('\n')} onChange={(t) => c({ _a: t, addons: lines(t) })} /></Row><Toggle label="Show this package" value={x.active} onChange={(active) => c({ active })} /></>}</Rows></Part>
          <Part title="Town pages" help="Add a town only if you really serve it, and write about that service: at least 200 characters of your own. Copied text for many towns hurts your place in Google."><Rows value={f.locations} onChange={set('locations')} blank={{ slug: '', name: '', text: '', delivery: '', active: false }} add="Add a town" max={20}>{(x, c) => <><Row><Field label="Town" value={x.name} onChange={(name) => c({ name })} /><Field label="How you deliver there" value={x.delivery} onChange={(delivery) => c({ delivery })} /></Row><Field label={`About your work there (${x.text.length} characters)`} multiline minRows={4} max={1500} value={x.text} onChange={(text) => c({ text })} /><Toggle label="Show this page" value={x.active} onChange={(active) => c({ active })} /></>}</Rows></Part>
          <Part title="Measurement and adverts" help="Google and Meta load only for visitors who allow it, and never receive names, numbers or wording.">
            <Row><Field label="Google Analytics ID" placeholder="G-…" value={f.analytics.ga4} onChange={(ga4) => put('analytics', { ga4 })} /><Field label="Meta Pixel ID" value={f.analytics.metaPixel} onChange={(metaPixel) => put('analytics', { metaPixel })} /><Field label="Google Ads ID" placeholder="AW-…" value={f.analytics.googleAds} onChange={(googleAds) => put('analytics', { googleAds })} /><Field label="Google Ads conversion label" value={f.analytics.googleAdsLabel} onChange={(googleAdsLabel) => put('analytics', { googleAdsLabel })} /><Field label="Search Console code" value={f.analytics.searchConsole} onChange={(searchConsole) => put('analytics', { searchConsole })} /></Row>
            <Toggle label="Ask visitors for permission with a small notice" value={f.analytics.ask} onChange={(ask) => put('analytics', { ask })} />
            {!f.analytics.ask && <Typography variant="body2" color="text.secondary">Without the notice, visitors are measured only if they allow it on the Ordering information page, so the numbers stay very low.</Typography>}
          </Part>
          <DataCheck />
        </div>
        <Box sx={{ position: 'sticky', bottom: 0, bgcolor: 'background.default', py: 2, zIndex: 2 }}>{note && <Alert severity={note.ok ? 'success' : 'warning'} sx={{ mb: 1 }} onClose={() => setNote(null)}>{note.text}</Alert>}<Button variant="contained" size="large" disabled={!dirty || busy} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</Button>{dirty && <Button onClick={() => { setF(JSON.parse(start)); setVersion((n) => n + 1); }}>Discard</Button>}</Box>
      </Stack>}</Loading>
      <Dialog open={history} onClose={() => setHistory(false)} fullWidth maxWidth="sm"><DialogTitle>Earlier versions</DialogTitle><DialogContent dividers>{s.data?.history.length ? s.data.history.map((h) => <Stack key={h.revision} direction="row" sx={{ justifyContent: 'space-between', py: 1 }}><Typography>{h.updatedAt ? when(h.updatedAt) : 'Starting settings'}{h.updatedBy ? `, by ${h.updatedBy}` : ''}</Typography><Button disabled={busy} onClick={async () => { setBusy(true); try { await api.post(BASE + '/settings/restore', { to: h.revision, revision: f.revision }); setNote({ ok: true, text: 'The earlier version is back.' }); setHistory(false); await s.reload(); } catch (e) { setNote({ text: errorText(e) }); setHistory(false); } setBusy(false); }}>Use this version</Button></Stack>) : 'Nothing has been changed yet.'}</DialogContent><DialogActions><Button onClick={() => setHistory(false)}>Close</Button></DialogActions></Dialog>
    </PageContainer>
  );
}
