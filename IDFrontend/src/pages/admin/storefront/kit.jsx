// Small shared pieces for the shop admin screens.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, CircularProgress, Stack, TextField } from '@mui/material';
import api from '../../../api';

export const BASE = '/api/workspace/storefront';
export const errorText = (e, fallback = 'Something went wrong. Nothing was changed.') => e?.response?.data?.message || (e?.response ? fallback : 'No connection. Check your internet and try again.');
export const money = (n) => (n == null ? '–' : '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 }));
export const rupees = (paise) => (paise == null ? '–' : money(paise / 100));
/** What was typed in rupees, as whole paise; null when empty, NaN when it is not a price. */
export const toPaise = (text) => { const s = String(text ?? '').replace(/[₹,\s]/g, ''); if (!s) return null; return /^\d{1,9}(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : NaN; };
export const fromPaise = (p) => (p == null ? '' : String(p / 100));
const format = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const formatDay = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
export const when = (v) => (v ? format.format(new Date(v)) : '–');
export const dayText = (v) => (v ? formatDay.format(new Date(v)) : '');

/** Loads when `key` changes; ignores answers that arrive late. */
export function useLoad(fn, key) {
  const [s, setS] = useState({ data: null, error: '', loading: true }), turn = useRef(0), call = useRef(fn);
  call.current = fn;
  const load = useCallback(async () => {
    const mine = ++turn.current;
    setS((x) => ({ ...x, loading: true, error: '' }));
    try { const { data } = await call.current(); if (mine === turn.current) setS({ data, error: '', loading: false }); } catch (e) { if (mine === turn.current) setS((x) => ({ ...x, loading: false, error: errorText(e, 'This could not be loaded.') })); }
  }, []);
  useEffect(() => { load(); }, [load, key]);
  return { ...s, reload: load, setData: (data) => setS((x) => ({ ...x, data })) };
}
export const Loading = ({ state, children }) => (
  <>{state.error && <Alert severity="warning" action={<Button onClick={state.reload}>Retry</Button>}>{state.error}</Alert>}{!state.data && state.loading && <CircularProgress size={24} aria-label="Loading" />}{state.data && children}</>
);
export const Field = ({ value, onChange, type, max, ...props }) => <TextField size="small" fullWidth value={value ?? ''} type={type} onChange={(e) => onChange(e.target.value)} slotProps={{ htmlInput: { maxLength: max }, ...(type === 'date' ? { inputLabel: { shrink: true } } : {}) }} {...props} />;
export const Pager = ({ page, pages, onPage }) => pages > 1 && <Stack direction="row" sx={{ gap: 1, alignItems: 'center' }}><Button disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>Page {page} of {pages}<Button disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button></Stack>;
/** Download a file that needs the staff login. */
export async function download(path, name, params) {
  const { data } = await api.get(path, { responseType: 'blob', params });
  const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
