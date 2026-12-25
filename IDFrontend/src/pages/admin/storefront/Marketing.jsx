import { useState } from 'react';
import { Alert, Box, Button, Chip, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import api from '../../../api';
import { PageContainer, SurfaceCard } from '../../../components/admin/AdminUiKit';
import { BASE, Field, Loading, download, errorText, rupees, useLoad } from './kit';

const day = (back) => new Date(Date.now() + 330 * 60000 - back * 864e5).toISOString().slice(0, 10);
const RANGES = [['Last 7 days', 6], ['Last 30 days', 29], ['Last 90 days', 89]];
const n = (v) => (v == null ? '–' : v.toLocaleString('en-IN'));

/** Visitors by day, drawn as plain bars: one series, so no legend. */
function Daily({ rows, from, to }) {
  const by = new Map(rows.map((r) => [r.date, r])), days = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 864e5) days.push(new Date(t).toISOString().slice(0, 10));
  const max = Math.max(1, ...rows.map((r) => r.visitors)), W = 720, H = 150, w = W / days.length;
  return (
    <Box><Typography fontWeight={600}>Visitors by day</Typography><Typography variant="body2" color="text.secondary">Highest: {max}</Typography>
      <svg viewBox={`0 0 ${W} ${H + 18}`} width="100%" role="img" aria-label={`Visitors by day from ${from} to ${to}. Highest day ${max}.`}><line x1="0" x2={W} y1={H} y2={H} stroke="#bdbdbd" />
        {days.map((d, i) => { const v = by.get(d)?.visitors || 0, h = (v / max) * (H - 6); return <g key={d}><rect x={i * w} y={0} width={w} height={H} fill="transparent"><title>{`${d}: ${v} visitors, ${by.get(d)?.views || 0} pages`}</title></rect>{v > 0 && <rect x={i * w + Math.min(1, w * 0.1)} y={H - h} width={Math.max(1, w - 2)} height={h} rx={Math.min(3, w / 4)} fill="#6650a4" pointerEvents="none" />}</g>; })}
        <text x="0" y={H + 14} fontSize="11" fill="#5f5f5f">{from}</text><text x={W} y={H + 14} fontSize="11" fill="#5f5f5f" textAnchor="end">{to}</text></svg></Box>
  );
}
const List = ({ title, head, rows, empty = 'Nothing in this period.' }) => <Box><Typography fontWeight={600} gutterBottom>{title}</Typography>{rows.length ? <Table size="small"><TableHead><TableRow>{head.map((h, i) => <TableCell key={h} align={i ? 'right' : 'left'}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{rows.map((r, i) => <TableRow key={i}>{r.map((c, j) => <TableCell key={j} align={j ? 'right' : 'left'}>{c}</TableCell>)}</TableRow>)}</TableBody></Table> : <Typography color="text.secondary">{empty}</Typography>}</Box>;

export default function Marketing({ onNavigate }) {
  const [range, setRange] = useState({ from: day(29), to: day(0) }), [note, setNote] = useState('');
  const s = useLoad(() => api.get(BASE + '/marketing', { params: range }), JSON.stringify(range)), d = s.data, t = d?.totals || {};
  const tiles = d ? [['Enquiries', n(t.enquiries)], ['Good leads', n(t.qualified)], ['Price requests', n(t.requests)], ['Confirmed orders', n(t.orders)], ['Waiting over 3 days', n(t.abandoned)], ['Visitors', n(t.visitors)], ['WhatsApp taps', n(t.whatsappTaps)], ['Enquiries per 100 visitors', t.conversion == null ? '–' : t.conversion], ['Repeat customers', n(t.repeatCustomers)], ...('revenuePaise' in t ? [['Money received', rupees(t.revenuePaise)], ['Order value', rupees(t.orderValuePaise)], ['Average order', rupees(t.averageOrderPaise)]] : [])] : [];
  return (
    <PageContainer title="Marketing" breadcrumb={['Workspace', 'Shop tools']} actions={<Button onClick={() => download(BASE + '/marketing.csv', `marketing-${range.from}-to-${range.to}.csv`, range).catch((e) => setNote(errorText(e, 'The file could not be made.')))}>Download (CSV)</Button>}>
      <SurfaceCard sx={{ p: { xs: 2, md: 3 } }}><Stack sx={{ gap: 3 }}>
        <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>{RANGES.map(([l, b]) => <Chip key={b} label={l} variant={range.from === day(b) && range.to === day(0) ? 'filled' : 'outlined'} onClick={() => setRange({ from: day(b), to: day(0) })} />)}<Field type="date" label="From" sx={{ width: 160 }} value={range.from} onChange={(from) => from && setRange({ ...range, from })} /><Field type="date" label="To" sx={{ width: 160 }} value={range.to} onChange={(to) => to && setRange({ ...range, to })} /></Stack>
        {note && <Alert severity="warning" onClose={() => setNote('')}>{note}</Alert>}
        <Loading state={s}>{d && <>
          <Box sx={{ display: 'grid', gap: '1px', bgcolor: 'divider', border: '1px solid', borderColor: 'divider', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))' }}>{tiles.map(([l, v]) => <Box key={l} sx={{ bgcolor: 'background.paper', p: 1.75 }}><Typography variant="h6" component="p">{v}</Typography><Typography variant="body2" color="text.secondary">{l}</Typography></Box>)}</Box>
          <Typography variant="body2" color="text.secondary">Enquiries, orders and money are complete. Visitors, views and taps count only people who allowed measurement, so the real numbers are higher and enquiries per 100 visitors can read high.</Typography>
          {d.daily.length > 0 && <Daily rows={d.daily} from={d.range.from} to={d.range.to} />}
          {(d.catalogue.suspiciousPrices > 0 || d.catalogue.weddingWithoutPhoto > 0) && <Alert severity="info" action={<Button onClick={() => onNavigate(d.catalogue.suspiciousPrices ? 'store-prices' : 'store-photos')}>Open</Button>}>{d.catalogue.weddingWithoutPhoto} wedding cards have no photo. {d.catalogue.suspiciousPrices} prices wait for a decision.</Alert>}
          <Box sx={{ display: 'grid', gap: 4, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
            <List title="Where visitors come from" head={['Source', 'Visitors', 'Enquiries']} rows={d.sources.map((x) => [x.name, x.visitors, x.enquiries])} /><List title="Campaigns" head={['Campaign', 'Visitors', 'Enquiries']} rows={d.campaigns.map((x) => [x.name, x.visitors, x.enquiries])} empty="Add utm_campaign to the links in your adverts to see them here." />
            <List title="Most viewed" head={['Product', 'Views']} rows={d.topViewed.map((x) => [x.name, x.count])} /><List title="Most shortlisted" head={['Product', 'Times']} rows={d.topSaved.map((x) => [x.name, x.count])} />
            <List title="Searches" head={['Words', 'Times']} rows={d.searches.map((x) => [x.term, x.count])} /><List title="Searches that found nothing" head={['Words', 'Times']} rows={d.emptySearches.map((x) => [x.term, x.count])} />
            <List title="What people did" head={['Action', 'Times']} rows={d.events.filter((x) => x.count).map((x) => [x.label, x.count])} />
          </Box></>}</Loading></Stack></SurfaceCard></PageContainer>
  );
}
