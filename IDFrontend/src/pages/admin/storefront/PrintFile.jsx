// A print file at the real size, made by the browser's own PDF writer: text
// stays as text with its fonts, so Hindi and Marathi letters join correctly.
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Alert, Box, Button, Chip, FormControlLabel, Stack, Switch, TextField, Typography } from '@mui/material';
import { PrintPage } from '../../../studio/print/PrintPage.jsx';
import { CheckList, usePrintCheck } from '../../../studio/print/PrintCheck.jsx';
import { BLEED_MM, sizeMm } from '../../../studio/print/printCheck.mjs';
import { fieldSetOf } from '../../../studio/print/printFields.mjs';

const MARK = 6; // room outside the bleed for cut marks
export default function PrintFile({ line, page, onFixAspect }) {
  const ordered = useMemo(() => sizeMm(line.options), [line.options]);
  const [typed, setTyped] = useState({ w: '', h: '' }), [background, setBackground] = useState(false), [printing, setPrinting] = useState(false);
  const size = ordered || sizeMm(null, { w: Number(typed.w), h: Number(typed.h) });
  const fieldSet = fieldSetOf(line.kind, true);
  const [measure, check, again] = usePrintCheck({ ...page, size, fieldSet });
  const clear = Boolean(size && check?.clear), draft = !clear;
  const print = async () => {
    setPrinting(true);
    await new Promise((r) => setTimeout(r, 150));
    const root = document.getElementById('sk-print-file');
    await Promise.all([document.fonts.ready, ...[...root.querySelectorAll('img')].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; })))]);
    const done = () => { setPrinting(false); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  };
  const sheet = size && { w: size.w + 2 * (BLEED_MM + MARK), h: size.h + 2 * (BLEED_MM + MARK) }, o = MARK + BLEED_MM;
  return (
    <Box>
      <Stack direction="row" sx={{ gap: 1, alignItems: 'center', mb: 1 }}><Typography sx={{ fontWeight: 600 }}>Print check</Typography>{check && <Chip size="small" color={clear ? 'success' : 'warning'} label={clear ? 'No problems found' : 'Not ready for print'} />}<Button size="small" onClick={again}>Check again</Button></Stack>
      {!ordered && <Stack direction="row" sx={{ gap: 1, mb: 1.5, alignItems: 'center', flexWrap: 'wrap' }}><TextField size="small" type="number" label="Width (mm)" sx={{ width: 130 }} value={typed.w} onChange={(e) => setTyped({ ...typed, w: e.target.value })} /><TextField size="small" type="number" label="Height (mm)" sx={{ width: 130 }} value={typed.h} onChange={(e) => setTyped({ ...typed, h: e.target.value })} /><Typography variant="body2" color="text.secondary">Measure the card. The order does not say its size.</Typography></Stack>}
      {measure}<CheckList result={check} onShow={onFixAspect} />
      <FormControlLabel control={<Switch checked={background} onChange={(e) => setBackground(e.target.checked)} />} label="Include the product photo behind the design" />
      <Typography variant="body2" color="text.secondary">Leave it off when printing on a ready-made card: only the wording is printed.</Typography>
      <Box sx={{ mt: 1 }}><Button variant="outlined" disabled={!size || printing} onClick={print}>{draft ? 'Make a draft PDF' : 'Make print PDF'}</Button></Box>
      {size && <Typography variant="body2" color="text.secondary">In the print window choose “Save as PDF”, margins “None”. The file is {size.w} × {size.h} mm with {BLEED_MM} mm bleed and cut marks, in RGB colours. {draft ? 'It is marked as a draft until the points above are solved.' : 'Convert it to your press’s CMYK profile if the job needs one.'}</Typography>}
      {printing && createPortal(
        <div id="sk-print-file">
          <style>{`@page{size:${sheet.w}mm ${sheet.h}mm;margin:0}@media screen{#sk-print-file{position:fixed;left:-30000px;top:0}}@media print{body>*:not(#sk-print-file){display:none!important}html,body{background:#fff!important;margin:0!important}}
#sk-print-file .sheet{position:relative;width:${sheet.w}mm;height:${sheet.h}mm;overflow:hidden;break-after:page;print-color-adjust:exact;-webkit-print-color-adjust:exact}
#sk-print-file .bleed{position:absolute;left:${MARK}mm;top:${MARK}mm;right:${MARK}mm;bottom:${MARK}mm;overflow:hidden}
#sk-print-file .trim{position:absolute;left:${BLEED_MM}mm;top:${BLEED_MM}mm;width:${size.w}mm;height:${size.h}mm}
#sk-print-file .trim .sk-ed-page{width:100%;height:100%;aspect-ratio:auto!important;overflow:visible;box-shadow:none;background:none}
#sk-print-file .sk-ed-photo{position:absolute;inset:-${BLEED_MM}mm;width:calc(100% + ${2 * BLEED_MM}mm);height:calc(100% + ${2 * BLEED_MM}mm);object-fit:cover}
#sk-print-file .cut{position:absolute;background:#000}`}</style>
          {page.doc.pages.map((p, i) => (
            <div className="sheet" key={i}>
              <div className="bleed" style={{ background: p.bg || undefined }}><div className="trim"><PrintPage {...page} doc={{ ...page.doc, pages: page.doc.pages.map((x) => (x.bg || background ? x : { ...x, bg: 'transparent' })) }} index={i} small={false} /></div></div>
              {[[0, o], [0, sheet.h - o], [sheet.w - MARK + 1, o], [sheet.w - MARK + 1, sheet.h - o]].map(([l, t], n) => <i key={'h' + n} className="cut" style={{ left: `${l}mm`, top: `${t}mm`, width: `${MARK - 1}mm`, height: '.1mm' }} />)}
              {[[o, 0], [sheet.w - o, 0], [o, sheet.h - MARK + 1], [sheet.w - o, sheet.h - MARK + 1]].map(([l, t], n) => <i key={'v' + n} className="cut" style={{ left: `${l}mm`, top: `${t}mm`, height: `${MARK - 1}mm`, width: '.1mm' }} />)}
              {draft && <span style={{ position: 'absolute', left: `${o + 4}mm`, top: '.8mm', font: '3mm sans-serif', color: '#b00020' }}>DRAFT, NOT CHECKED FOR PRINT</span>}
            </div>))}
        </div>, document.body)}
    </Box>
  );
}
