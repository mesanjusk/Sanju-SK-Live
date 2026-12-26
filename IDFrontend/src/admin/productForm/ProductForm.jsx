import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import MediaPicker from './MediaPicker';
import {
  BADGES, DELIVERY_METHODS, DIGITAL_FORMATS, DISPLAY_KINDS, PRODUCT_TYPES, RENDERERS, SECTIONS, STATUSES, TEMPLATE_ROLES, UNITS,
  catalogueOrder, emptyForm, formProblems, fromPrice, fromView, slugify, templateDocument, templateSummary, toPayload,
} from './productFormModel.mjs';

const ProductMasterEditor = lazy(() => import('../../components/ProductMasterEditor.jsx'));

const input = 'mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200 disabled:bg-gray-50';
const label = 'block text-sm font-medium text-gray-700';
const hint = 'mt-1 text-xs text-gray-500';
const card = 'scroll-mt-24 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm';
const btn = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-40';
const thumb = url => (url && url.includes('/image/upload/') ? url.replace('/image/upload/', '/image/upload/c_limit,w_200,h_200,f_auto,q_auto/') : url);
const videoThumb = url => (url ? url.replace('/video/upload/', '/video/upload/so_0,c_limit,w_200,h_200/').replace(/\.[a-z0-9]+$/i, '.jpg') : url);
const message = (e, fallback) => e?.response?.data?.message || e?.response?.data?.error || fallback;
const rupees = n => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const listOf = d => (Array.isArray(d) ? d : d?.result || d?.items || []);

function Section({ id, letter, title, children, problems }) {
  return (
    <section id={'pf-' + id} className={card} aria-labelledby={'pf-h-' + id}>
      <h3 id={'pf-h-' + id} className="mb-4 flex items-center gap-2 text-lg font-bold text-gray-900">
        <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-violet-100 px-2 text-xs font-bold text-violet-800">{letter}</span>
        {title}
      </h3>
      {problems?.length > 0 && <ul className="mb-3 list-disc rounded-lg bg-amber-50 py-2 pl-8 pr-3 text-sm text-amber-900">{problems.map(p => <li key={p}>{p}</li>)}</ul>}
      {children}
    </section>
  );
}

const Field = ({ text, help, children, className = '' }) => (
  <label className={label + ' ' + className}>{text}{children}{help && <span className={hint + ' block font-normal'}>{help}</span>}</label>
);

export default function ProductForm({ productId, permissions, onDone }) {
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyForm);
  const [saved, setSaved] = useState(null); // JSON of the last saved payload, for "unsaved changes"
  const [state, setState] = useState({ status: productId ? 'loading' : 'ready', message: '' });
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState(null);
  const [cats, setCats] = useState({ categories: [], subcategories: [], religions: [] });
  const [picker, setPicker] = useState(null);
  const [template, setTemplate] = useState({ status: 'idle' });
  const [preview, setPreview] = useState(false);
  const [variants, setVariants] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const top = useRef(null);
  const can = p => permissions?.has?.(p) ?? true;
  const canTemplates = can('templates.manage') && can('designs.edit');

  // ---- load ----------------------------------------------------------------------
  useEffect(() => {
    Promise.all([api.get('/api/categories'), api.get('/api/subcategories'), api.get('/api/religions/GetReligionList').catch(() => ({ data: [] }))])
      .then(([c, s, r]) => setCats({ categories: listOf(c.data), subcategories: listOf(s.data), religions: listOf(r.data) }))
      .catch(() => setNotice({ tone: 'error', text: 'Categories could not be loaded. Reload to try again.' }));
  }, []);

  const load = useCallback(async () => {
    if (!productId) { const f = emptyForm(); setForm(f); setSaved(JSON.stringify(toPayload(f))); return; }
    setState({ status: 'loading', message: '' });
    try {
      const { data } = await api.get('/api/platform/catalogue/products/' + productId);
      const f = fromView(data);
      setForm(f);
      setSaved(JSON.stringify(toPayload(f)));
      setState({ status: 'ready', message: '' });
    } catch (e) {
      setState({ status: 'error', message: message(e, 'This product could not be loaded.') });
    }
  }, [productId]);
  useEffect(() => { load(); }, [load]);

  // Section D: the product's SK Design Studio template, if any.
  const loadTemplate = useCallback(async uuid => {
    if (!uuid || !canTemplates) { setTemplate({ status: uuid ? 'no-access' : 'idle' }); return; }
    setTemplate({ status: 'loading' });
    try {
      const { data } = await api.get('/api/platform/templates', { params: { productUuid: uuid } });
      const list = data.templates || [];
      const chosen = list.find(t => t.status === 'published') || list[0];
      if (!chosen) { setTemplate({ status: 'none' }); return; }
      const design = (await api.get('/api/platform/designs/' + chosen.designUuid)).data;
      setTemplate({ status: 'ready', template: chosen, count: list.length, design, summary: templateSummary(design.document) });
    } catch {
      setTemplate({ status: 'error' });
    }
  }, [canTemplates]);
  useEffect(() => { if (form.productUuid) loadTemplate(form.productUuid); }, [form.productUuid, loadTemplate]);

  const dirty = saved !== null && JSON.stringify(toPayload(form)) !== saved;
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // ---- editing helpers ----------------------------------------------------------------
  const set = (section, patch) => setForm(f => ({ ...f, [section]: { ...f[section], ...patch } }));
  const setBasic = patch => set('basic', patch);
  const subcats = useMemo(() => cats.subcategories.filter(s => String(s.categoryId?._id ?? s.categoryId) === String(form.basic.category)), [cats.subcategories, form.basic.category]);
  const problems = formProblems(form, { publishing: true });
  const draftProblems = formProblems(form);
  const problemsFor = id => (showProblems ? problems.filter(p => p[0] === id).map(p => p[1]) : []);
  const setTier = (i, patch) => setBasic({ quantityPricing: form.basic.quantityPricing.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  const quickTiers = () => {
    const q = [100, 200, 500, 1000, 2000];
    setBasic({ quantityPricing: q.map((min, i) => ({ minQty: min, maxQty: i < q.length - 1 ? q[i + 1] - 1 : '', price: '' })) });
  };

  const displayIds = form.displayMedia.items.map(i => i.assetUuid).filter(Boolean);
  const addDisplay = (assets, kind) => {
    const items = [...form.displayMedia.items];
    for (const a of assets) {
      if (items.some(i => i.assetUuid === a.assetUuid)) continue;
      const k = kind === 'video' ? 'video' : (!items.some(i => i.kind === 'thumbnail') && !items.filter(i => i.kind !== 'video').length ? 'thumbnail' : 'photo');
      items.push({ assetUuid: a.assetUuid, kind: k, alt: '', url: a.originalUrl, resourceType: kind === 'video' ? 'video' : 'image' });
    }
    set('displayMedia', { items: items.slice(0, 12) });
  };
  const updateDisplay = (i, patch) => set('displayMedia', { items: form.displayMedia.items.map((x, j) => {
    if (j === i) return { ...x, ...patch };
    // Only one thumbnail: the previous one becomes a photo.
    return patch.kind === 'thumbnail' && x.kind === 'thumbnail' ? { ...x, kind: 'photo' } : x;
  }) });
  const moveDisplay = (i, d) => {
    const items = [...form.displayMedia.items];
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    set('displayMedia', { items });
  };
  const addTemplate = assets => setForm(f => ({
    ...f,
    templateMedia: [...f.templateMedia, ...assets.filter(a => !f.templateMedia.some(t => t.assetUuid === a.assetUuid)).map(a => ({
      assetUuid: a.assetUuid, url: a.originalUrl, name: a.name || '',
      role: /\.svg($|\?)/i.test(a.originalUrl) ? 'svg' : a.format === 'png' ? 'png' : (f.templateMedia.length ? 'page' : 'blank'),
      page: f.templateMedia.filter(t => t.role === 'page').length + 1,
    }))].slice(0, 40),
  }));
  const updateTemplate = (i, patch) => setForm(f => ({ ...f, templateMedia: f.templateMedia.map((t, j) => (j === i ? { ...t, ...patch } : t)) }));

  // ---- saving ---------------------------------------------------------------------------
  async function save(status, { then } = {}) {
    setShowProblems(status === 'published');
    const blocking = status === 'published' ? problems : draftProblems;
    if (blocking.length) {
      setNotice({ tone: 'error', text: blocking.map(p => p[1]).join(' ') });
      document.getElementById('pf-' + blocking[0][0])?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return null;
    }
    setBusy(status);
    setNotice(null);
    try {
      const body = toPayload(form, status);
      const { data } = form.id
        ? await api.put('/api/platform/catalogue/products/' + form.id, body)
        : await api.post('/api/platform/catalogue/products', body);
      const next = fromView(data);
      setForm(next);
      setSaved(JSON.stringify(toPayload(next)));
      if (!form.id) navigate('/admin?tab=listings&product=' + data.id, { replace: true });
      setNotice({ tone: 'ok', text: { published: 'Published. Customers can now see this product.', hidden: 'Saved and hidden from the website.', draft: 'Saved as a draft. It is not on the website.' }[data.status] });
      if (then) await then(next);
      return next;
    } catch (e) {
      const status409 = e?.response?.status === 409;
      setNotice({ tone: 'error', text: message(e, 'The product could not be saved.') + (status409 && /changed this product/.test(message(e, '')) ? ' Your edits are still on screen; copy anything you need, then reload.' : '') });
      return null;
    } finally {
      setBusy('');
    }
  }

  async function openStudio(saved) {
    const doc = templateDocument(saved);
    try {
      const { data } = await api.get('/api/platform/templates', { params: { productUuid: saved.productUuid } });
      const existing = (data.templates || []).find(t => t.status === 'published') || (data.templates || [])[0];
      if (existing) { navigate('/admin?tab=design-studio&design=' + existing.designUuid); return; }
      if (!doc) {
        setNotice({ tone: 'error', text: 'Saved. To create the design template, give the design size in section D (or the print size in section E).' });
        document.getElementById('pf-design')?.scrollIntoView({ behavior: 'smooth' });
        return;
      }
      const created = await api.post('/api/platform/templates', { productUuid: saved.productUuid, title: saved.basic.title, document: doc });
      navigate('/admin?tab=design-studio&design=' + created.data.design.designUuid);
    } catch (e) {
      setNotice({ tone: 'error', text: 'Saved, but SK Design Studio could not be opened: ' + message(e, 'please try again.') });
    }
  }

  const back = () => {
    if (dirty && !window.confirm('You have unsaved changes. Leave without saving?')) return;
    onDone();
  };

  if (state.status === 'loading') return <p role="status" className="p-6 text-gray-600">Loading product…</p>;
  if (state.status === 'error') return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
      <p role="alert" className="text-red-800">{state.message}</p>
      <div className="mt-3 flex gap-2"><button type="button" className={btn} onClick={load}>Try again</button><button type="button" className={btn} onClick={onDone}>Back to products</button></div>
    </div>
  );

  const b = form.basic, p = form.production, s = form.seo;
  const shown = catalogueOrder(form.displayMedia.items);
  const digital = b.productType !== 'physical';
  const seoTitle = s.seoTitle || b.title;
  const seoDesc = s.seoDescription || b.description.slice(0, 160);
  const isPublished = form.status === 'published';

  return (
    <div ref={top} className="pb-28">
      {/* header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <button type="button" onClick={back} className="text-sm font-semibold text-violet-700 hover:underline">← All products</button>
          <h2 className="mt-1 text-2xl font-bold text-gray-900">{form.id ? b.title || 'Untitled product' : 'New product'}</h2>
          <p className="text-xs text-gray-500">
            {form.productUuid ? <>Product UUID <code className="rounded bg-gray-100 px-1">{form.productUuid}</code> · used by every section, template and order</> : 'A permanent product UUID is created on the first save.'}
          </p>
        </div>
        <span className={'rounded-full px-3 py-1 text-xs font-bold ' + ({ published: 'bg-green-100 text-green-800', draft: 'bg-gray-100 text-gray-700', hidden: 'bg-amber-100 text-amber-800' }[form.status])}>
          {{ published: 'Published', draft: 'Draft', hidden: 'Hidden' }[form.status]}{dirty ? ' · unsaved changes' : ''}
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="Product form sections" className="hidden lg:block">
          <ol className="sticky top-4 space-y-1">
            {SECTIONS.map(([id, letter, title]) => {
              const n = (showProblems ? problems : draftProblems).filter(x => x[0] === id).length;
              return (
                <li key={id}>
                  <a href={'#pf-' + id} onClick={e => { e.preventDefault(); document.getElementById('pf-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-violet-50">
                    <span className="w-7 text-xs font-bold text-violet-700">{letter}</span>{title}
                    {n > 0 && <span className="ml-auto rounded-full bg-amber-100 px-1.5 text-xs font-bold text-amber-800" aria-label={n + ' to fix'}>{n}</span>}
                  </a>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="space-y-5">
          {notice && <div role={notice.tone === 'error' ? 'alert' : 'status'} className={'rounded-xl border p-3 text-sm ' + (notice.tone === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-green-200 bg-green-50 text-green-800')}>{notice.text}</div>}

          {/* A */}
          <Section id="basic" letter="A" title="Basic product details" problems={problemsFor('basic')}>
            <div className="grid gap-4 md:grid-cols-2">
              <Field text="Product name *" className="md:col-span-2">
                <input className={input} value={b.title} maxLength={140} onChange={e => setBasic({ title: e.target.value })} required />
              </Field>
              <Field text="Product code / SKU" help="Letters, numbers, - and _. Must be unique.">
                <input className={input + ' uppercase'} value={b.sku} maxLength={40} onChange={e => setBasic({ sku: e.target.value.toUpperCase() })} placeholder="e.g. WC-101" />
              </Field>
              <Field text="Badge">
                <select className={input} value={b.badge} onChange={e => setBasic({ badge: e.target.value })}>{BADGES.map(x => <option key={x} value={x}>{x || 'No badge'}</option>)}</select>
              </Field>
              <Field text="Category *">
                <select className={input} value={b.category} onChange={e => setBasic({ category: e.target.value, subcategory: '' })}>
                  <option value="">Choose a category</option>
                  {cats.categories.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
                </select>
              </Field>
              <Field text="Subcategory">
                <select className={input} value={b.subcategory} onChange={e => setBasic({ subcategory: e.target.value })} disabled={!b.category}>
                  <option value="">{b.category ? (subcats.length ? 'None' : 'No subcategories in this category') : 'Choose a category first'}</option>
                  {subcats.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
                </select>
              </Field>
              <Field text="Product type">
                <select className={input} value={b.productType} onChange={e => setBasic({ productType: e.target.value })}>{PRODUCT_TYPES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
              </Field>
              <Field text="Specialised renderer" help="The same form is used for every product type.">
                <select className={input} value={b.renderer} onChange={e => setBasic({ renderer: e.target.value })}>{RENDERERS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
              </Field>
              {cats.religions.length > 0 && (
                <Field text="Religion / community (optional)">
                  <select className={input} value={b.religions} onChange={e => setBasic({ religions: e.target.value })}>
                    <option value="">Any</option>
                    {cats.religions.map(r => <option key={r.religion_uuid || r._id} value={r.religion_uuid || r._id}>{r.name}</option>)}
                  </select>
                </Field>
              )}
              <Field text="Description" className="md:col-span-2" help="Shown on the product page. Required to publish.">
                <textarea className={input} rows={4} maxLength={5000} value={b.description} onChange={e => setBasic({ description: e.target.value })} />
              </Field>
              <Field text="Size"><input className={input} value={b.size} maxLength={120} onChange={e => setBasic({ size: e.target.value })} placeholder="e.g. 5 × 7 in, A4" /></Field>
              <Field text="Material"><input className={input} value={b.material} maxLength={160} onChange={e => setBasic({ material: e.target.value })} placeholder="e.g. 300 GSM art card" /></Field>
              <Field text="Customisation details" className="md:col-span-2">
                <textarea className={input} rows={2} maxLength={1000} value={b.customizationDetails} onChange={e => setBasic({ customizationDetails: e.target.value })} placeholder="What customers can change: names, dates, photo…" />
              </Field>
            </div>

            <h4 className="mb-2 mt-6 font-semibold text-gray-900">Pricing</h4>
            <div className="grid gap-4 md:grid-cols-2">
              <Field text="Base price per piece (₹)" help="Used when there are no quantity slabs.">
                <input className={input} inputMode="decimal" value={b.price} onChange={e => /^\d*\.?\d{0,2}$/.test(e.target.value) && setBasic({ price: e.target.value })} />
              </Field>
              <div className="self-end text-sm text-gray-600">Website shows: <strong>from {rupees(fromPrice(form))}</strong> per piece</div>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full text-sm">
                <caption className="sr-only">Quantity price slabs</caption>
                <thead><tr className="text-left text-xs uppercase text-gray-500"><th className="py-1 pr-2">From qty</th><th className="py-1 pr-2">To qty (blank = and more)</th><th className="py-1 pr-2">Price per piece (₹)</th><th /></tr></thead>
                <tbody>
                  {b.quantityPricing.map((t, i) => (
                    <tr key={i}>
                      <td className="py-1 pr-2"><input aria-label={'Slab ' + (i + 1) + ' from quantity'} className={input} inputMode="numeric" value={t.minQty} onChange={e => /^\d*$/.test(e.target.value) && setTier(i, { minQty: e.target.value })} /></td>
                      <td className="py-1 pr-2"><input aria-label={'Slab ' + (i + 1) + ' to quantity'} className={input} inputMode="numeric" value={t.maxQty} onChange={e => /^\d*$/.test(e.target.value) && setTier(i, { maxQty: e.target.value })} /></td>
                      <td className="py-1 pr-2"><input aria-label={'Slab ' + (i + 1) + ' price'} className={input} inputMode="decimal" value={t.price} onChange={e => /^\d*\.?\d{0,2}$/.test(e.target.value) && setTier(i, { price: e.target.value })} /></td>
                      <td className="py-1"><button type="button" className="text-sm text-red-600" onClick={() => setBasic({ quantityPricing: b.quantityPricing.filter((_, j) => j !== i) })} aria-label={'Remove slab ' + (i + 1)}>Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={btn} onClick={() => setBasic({ quantityPricing: [...b.quantityPricing, { minQty: '', maxQty: '', price: '' }] })} disabled={b.quantityPricing.length >= 24}>+ Add slab</button>
                {!b.quantityPricing.length && <button type="button" className={btn} onClick={quickTiers}>Quick slabs: 100 / 200 / 500 / 1000 / 2000</button>}
              </div>
            </div>
            <div className="mt-5 rounded-xl bg-gray-50 p-3 text-sm text-gray-700">
              <strong>Size variants and variant pricing</strong> ({form.variantCount} saved).{' '}
              {form.id
                ? <button type="button" className="font-semibold text-violet-700 underline" onClick={() => (dirty ? setNotice({ tone: 'error', text: 'Save your changes before editing variants.' }) : setVariants(true))}>Edit variants</button>
                : 'Save the product first to add variants.'}
            </div>
          </Section>

          {/* B */}
          <Section id="display" letter="B" title="Product display media" problems={problemsFor('display')}>
            <p className="mb-3 text-sm text-gray-600">Real photos, mockups, finished samples, videos and the catalogue thumbnail. These are what customers see on the website. The first four images (thumbnail first) are shown.</p>
            <ul className="space-y-2">
              {form.displayMedia.items.map((item, i) => (
                <li key={item.assetUuid || item.legacyUrl} className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 p-2">
                  <img src={item.kind === 'video' ? videoThumb(item.url) : thumb(item.url)} alt="" className="h-16 w-16 rounded-lg bg-gray-50 object-cover" />
                  <div className="grid min-w-[220px] flex-1 gap-2 sm:grid-cols-2">
                    <select aria-label="Media type" className={input + ' mt-0'} value={item.kind} onChange={e => updateDisplay(i, { kind: e.target.value })}>
                      {DISPLAY_KINDS.filter(([v]) => (item.resourceType === 'video' ? v === 'video' : v !== 'video')).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                    </select>
                    <input aria-label="Image description for search engines and screen readers" className={input + ' mt-0'} maxLength={160} placeholder="Describe the image" value={item.alt} onChange={e => updateDisplay(i, { alt: e.target.value })} />
                  </div>
                  <div className="flex gap-1">
                    <button type="button" className={btn} onClick={() => moveDisplay(i, -1)} disabled={i === 0} aria-label="Move up">↑</button>
                    <button type="button" className={btn} onClick={() => moveDisplay(i, 1)} disabled={i === form.displayMedia.items.length - 1} aria-label="Move down">↓</button>
                    <button type="button" className={btn + ' text-red-600'} onClick={() => set('displayMedia', { items: form.displayMedia.items.filter((_, j) => j !== i) })}>Remove</button>
                  </div>
                  {item.legacyUrl && <p className="w-full text-xs text-gray-500">Saved before the media library; kept as is.</p>}
                </li>
              ))}
            </ul>
            {!form.displayMedia.items.length && <p className="rounded-xl border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500">No display media yet.</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={btn} onClick={() => setPicker('display-image')} disabled={form.displayMedia.items.length >= 12}>+ Add photos, mockups or samples</button>
              <button type="button" className={btn} onClick={() => setPicker('display-video')} disabled={form.displayMedia.items.length >= 12}>+ Add a product video</button>
            </div>
            {shown.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">On the website, in this order</p>
                <div className="mt-1 flex gap-2">{shown.map(item => <img key={item.assetUuid || item.legacyUrl} src={thumb(item.url)} alt="" className="h-20 w-20 rounded-lg object-cover ring-1 ring-gray-200" />)}</div>
              </div>
            )}
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <Field text="YouTube video link (optional)"><input className={input} value={form.displayMedia.youtubeUrl} onChange={e => set('displayMedia', { youtubeUrl: e.target.value })} placeholder="https://youtube.com/…" /></Field>
              <Field text="Instagram link (optional)"><input className={input} value={form.displayMedia.instagramUrl} onChange={e => set('displayMedia', { instagramUrl: e.target.value })} placeholder="https://instagram.com/…" /></Field>
            </div>
          </Section>

          {/* C */}
          <Section id="template" letter="C" title="Editable template media" problems={problemsFor('template')}>
            <p className="mb-3 text-sm text-gray-600">Blank artwork, front and back designs, extra pages, transparent PNGs, SVG elements, backgrounds, decorations and logos for SK Design Studio. <strong>These are never shown as catalogue covers.</strong></p>
            <ul className="space-y-2">
              {form.templateMedia.map((t, i) => (
                <li key={t.assetUuid + i} className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 p-2">
                  <img src={thumb(t.url)} alt="" className="h-16 w-16 rounded-lg bg-[repeating-conic-gradient(#eee_0_25%,#fff_0_50%)] bg-[length:12px_12px] object-contain" />
                  <span className="min-w-[120px] flex-1 truncate text-sm">{t.name || 'Artwork'}</span>
                  <select aria-label="Use in the template as" className={input + ' mt-0 w-auto'} value={t.role} onChange={e => updateTemplate(i, { role: e.target.value })}>{TEMPLATE_ROLES.map(([v, x]) => <option key={v} value={v}>{x}</option>)}</select>
                  {t.role === 'page' && <label className="text-sm">Page <input aria-label="Page number" className={input + ' mt-0 inline-block w-20'} inputMode="numeric" value={t.page ?? 1} onChange={e => /^\d{0,3}$/.test(e.target.value) && updateTemplate(i, { page: e.target.value })} /></label>}
                  <button type="button" className={btn + ' text-red-600'} onClick={() => setForm(f => ({ ...f, templateMedia: f.templateMedia.filter((_, j) => j !== i) }))}>Remove</button>
                </li>
              ))}
            </ul>
            {!form.templateMedia.length && <p className="rounded-xl border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500">No template media yet.</p>}
            <button type="button" className={btn + ' mt-3'} onClick={() => setPicker('template')} disabled={form.templateMedia.length >= 40}>+ Add template artwork</button>
            <p className={hint}>When the template is first created, page backgrounds come from: a numbered page, else Front (page 1) / Back (page 2), else Blank artwork. Other items are available in the studio media library.</p>
          </Section>

          {/* D */}
          <Section id="design" letter="D" title="Design configuration" problems={problemsFor('design')}>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field text="Unit"><select className={input} value={form.design.unit} onChange={e => set('design', { unit: e.target.value })}>{UNITS.map(u => <option key={u}>{u}</option>)}</select></Field>
              <Field text="Width"><input className={input} inputMode="decimal" value={form.design.width} onChange={e => /^\d*\.?\d{0,3}$/.test(e.target.value) && set('design', { width: e.target.value })} /></Field>
              <Field text="Height"><input className={input} inputMode="decimal" value={form.design.height} onChange={e => /^\d*\.?\d{0,3}$/.test(e.target.value) && set('design', { height: e.target.value })} /></Field>
              <Field text="Pages"><input className={input} inputMode="numeric" value={form.design.pages} onChange={e => /^\d{0,2}$/.test(e.target.value) && set('design', { pages: e.target.value })} /></Field>
            </div>
            {p.printWidth !== '' && p.printHeight !== '' && <button type="button" className="mt-2 text-sm font-semibold text-violet-700 underline" onClick={() => set('design', { unit: p.unit, width: String(p.printWidth), height: String(p.printHeight) })}>Use the print size from section E</button>}
            <p className={hint}>Used when the design template is created. Editable text fields, locked layers, allowed fonts, styles and colours, and customer photo replacement are set on each layer in SK Design Studio and enforced by the server.</p>

            <div className="mt-4 rounded-xl border border-violet-100 bg-violet-50/60 p-4 text-sm">
              <p className="font-semibold text-gray-900">SK Design Studio template</p>
              {!form.productUuid && <p className="text-gray-600">Save the product, then use “Save and open SK Design Studio”.</p>}
              {template.status === 'loading' && <p role="status">Checking the template…</p>}
              {template.status === 'no-access' && <p className="text-gray-600">You need the templates permission to see the design template.</p>}
              {template.status === 'error' && <p className="text-red-700">The template could not be loaded. <button type="button" className="underline" onClick={() => loadTemplate(form.productUuid)}>Try again</button></p>}
              {template.status === 'none' && <p className="text-gray-600">No template yet. “Save and open SK Design Studio” creates one with the size and artwork above.</p>}
              {template.status === 'ready' && (
                <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3">
                  <dt className="text-gray-500">Status</dt><dd className="sm:col-span-2">{template.template.status === 'published' ? <span className="font-semibold text-green-700">Published — customers can personalise it</span> : 'Draft — not offered to customers yet'}</dd>
                  <dt className="text-gray-500">Revision</dt><dd className="sm:col-span-2">{template.design.revision}{template.template.publishedRevisionUuid && template.template.publishedRevisionUuid !== template.design.revisionUuid ? ' (unpublished changes)' : ''}</dd>
                  <dt className="text-gray-500">Size · pages</dt><dd className="sm:col-span-2">{template.summary.size} · {template.summary.pages}</dd>
                  <dt className="text-gray-500">Editable text fields</dt><dd className="sm:col-span-2">{template.summary.textFields}</dd>
                  <dt className="text-gray-500">Customer photos</dt><dd className="sm:col-span-2">{template.summary.photoFields ? template.summary.photoFields + ' replaceable' : 'Not allowed'}</dd>
                  <dt className="text-gray-500">Locked layers</dt><dd className="sm:col-span-2">{template.summary.locked} of {template.summary.layers}</dd>
                  <dt className="text-gray-500">Allowed fonts</dt><dd className="sm:col-span-2">{template.summary.fonts.join(', ') || '—'}</dd>
                  <dt className="text-gray-500">Allowed colours</dt><dd className="flex gap-1 sm:col-span-2">{template.summary.colours.length ? template.summary.colours.map(c => <span key={c} title={c} className="inline-block h-4 w-4 rounded-full ring-1 ring-gray-300" style={{ background: c }} />) : '—'}</dd>
                </dl>
              )}
              {template.status === 'ready' && template.count > 1 && <p className={hint}>{template.count} templates exist for this product; showing the {template.template.status === 'published' ? 'published' : 'latest'} one.</p>}
            </div>
          </Section>

          {/* E */}
          <Section id="production" letter="E" title="Production configuration" problems={problemsFor('production')}>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field text="Unit"><select className={input} value={p.unit} onChange={e => set('production', { unit: e.target.value })}>{UNITS.map(u => <option key={u}>{u}</option>)}</select></Field>
              <Field text="Print width"><input className={input} inputMode="decimal" value={p.printWidth} onChange={e => /^\d*\.?\d{0,3}$/.test(e.target.value) && set('production', { printWidth: e.target.value })} /></Field>
              <Field text="Print height"><input className={input} inputMode="decimal" value={p.printHeight} onChange={e => /^\d*\.?\d{0,3}$/.test(e.target.value) && set('production', { printHeight: e.target.value })} /></Field>
              <Field text="DPI" help="Resolution artwork should have at print size (72–1200)."><input className={input} inputMode="numeric" value={p.dpi} onChange={e => /^\d{0,4}$/.test(e.target.value) && set('production', { dpi: e.target.value })} /></Field>
              <Field text={'Bleed (' + p.unit + ')'}><input className={input} inputMode="decimal" value={p.bleed} onChange={e => /^\d*\.?\d{0,3}$/.test(e.target.value) && set('production', { bleed: e.target.value })} /></Field>
              <Field text={'Safe margin (' + p.unit + ')'}><input className={input} inputMode="decimal" value={p.safeMargin} onChange={e => /^\d*\.?\d{0,3}$/.test(e.target.value) && set('production', { safeMargin: e.target.value })} /></Field>
              <Field text="Paper size"><input className={input} maxLength={60} value={p.paperSize} onChange={e => set('production', { paperSize: e.target.value })} placeholder="e.g. A4, 12 × 18 in" /></Field>
              <Field text="Paper / material"><input className={input} maxLength={120} value={p.paperMaterial} onChange={e => set('production', { paperMaterial: e.target.value })} placeholder="e.g. 300 GSM art card" /></Field>
              <Field text="Printing sides"><select className={input} value={p.duplex} onChange={e => set('production', { duplex: e.target.value })}><option value="single">Single-sided</option><option value="double">Double-sided (duplex)</option></select></Field>
            </div>
            <fieldset className="mt-4">
              <legend className={label}>Digital output formats{digital ? ' *' : ''}</legend>
              <div className="mt-1 flex flex-wrap gap-4">{DIGITAL_FORMATS.map(([v, t]) => (
                <label key={v} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.digitalFormats.includes(v)} onChange={e => set('production', { digitalFormats: e.target.checked ? [...p.digitalFormats, v] : p.digitalFormats.filter(x => x !== v) })} />{t}</label>
              ))}</div>
              <p className={hint}>Digital files are RGB. CMYK and PDF/X output are not available yet.</p>
            </fieldset>
            <fieldset className="mt-4">
              <legend className={label}>Delivery methods</legend>
              <div className="mt-1 flex flex-wrap gap-4">{DELIVERY_METHODS.filter(([v]) => b.productType !== 'digital' || ['digital', 'whatsapp'].includes(v)).map(([v, t]) => (
                <label key={v} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.deliveryMethods.includes(v)} onChange={e => set('production', { deliveryMethods: e.target.checked ? [...p.deliveryMethods, v] : p.deliveryMethods.filter(x => x !== v) })} />{t}</label>
              ))}</div>
            </fieldset>
          </Section>

          {/* SEO */}
          <Section id="seo" letter="SEO" title="Search engines and URL" problems={problemsFor('seo')}>
            <div className="grid gap-4">
              <Field text={'SEO title (' + s.seoTitle.length + '/70)'} help="Leave blank to use the product name.">
                <input className={input} maxLength={70} value={s.seoTitle} onChange={e => set('seo', { seoTitle: e.target.value })} placeholder={b.title} />
              </Field>
              <Field text={'SEO description (' + s.seoDescription.length + '/170)'} help="One or two sentences for Google results. Leave blank to use the start of the description.">
                <textarea className={input} rows={2} maxLength={170} value={s.seoDescription} onChange={e => set('seo', { seoDescription: e.target.value })} />
              </Field>
              <Field text="SEO keywords" help="Comma-separated, e.g. wedding card Gondia, laser cut invitation">
                <input className={input} maxLength={300} value={s.seoKeywords} onChange={e => set('seo', { seoKeywords: e.target.value })} />
              </Field>
              <Field text="URL slug" help={form.id && isPublished ? 'Changing the URL of a published product breaks links already shared or indexed.' : 'Leave blank to create one from the product name when saving.'}>
                <div className="mt-1 flex gap-2">
                  <span className="self-center whitespace-nowrap text-sm text-gray-500">sanjusk.in/products/</span>
                  <input className={input + ' mt-0'} maxLength={90} value={s.slug} onChange={e => set('seo', { slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} />
                  <button type="button" className={btn} onClick={() => set('seo', { slug: slugify(b.title) })} disabled={!b.title}>From name</button>
                </div>
              </Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.searchIndexable} onChange={e => set('seo', { searchIndexable: e.target.checked })} /> Allow search engines to index this product</label>
            </div>
            <div className="mt-4 rounded-xl border border-gray-200 p-3" aria-label="Search result preview">
              <p className="text-xs text-gray-500">Google preview</p>
              <p className="truncate text-xs text-green-800">www.sanjusk.in › products › {s.slug || slugify(b.title) || 'product'}</p>
              <p className="truncate text-lg text-blue-800">{seoTitle || 'Product name'}</p>
              <p className="line-clamp-2 text-sm text-gray-700">{seoDesc || 'Add a description.'}</p>
            </div>
          </Section>

          {/* F */}
          <Section id="publish" letter="F" title="Save and publish">
            <fieldset>
              <legend className={label}>Status after “Save product”</legend>
              <div className="mt-2 space-y-2">{STATUSES.map(([v, t]) => (
                <label key={v} className="flex items-center gap-2 text-sm"><input type="radio" name="pf-status" value={v} checked={form.status === v} onChange={() => setForm(f => ({ ...f, status: v }))} disabled={!can('products.publish') && (v === 'published' || form.status === 'published')} />{t}</label>
              ))}</div>
            </fieldset>
            {!can('products.publish') && <p className={hint}>You can save drafts. Publishing needs the publish permission.</p>}
            {problems.length > 0 && (
              <div className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-semibold">Before publishing:</p>
                <ul className="list-disc pl-5">{problems.map(([, t]) => <li key={t}>{t}</li>)}</ul>
              </div>
            )}
          </Section>
        </div>
      </div>

      {/* action bar (section F) */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,.06)] backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-gray-500" role="status">{busy ? 'Saving…' : dirty ? 'Unsaved changes' : form.id ? 'All changes saved' : ''}</span>
          <button type="button" className={btn} onClick={() => setPreview(true)}>Preview product</button>
          <button type="button" className={btn} disabled={!!busy || form.status === 'published' && !can('products.publish')} onClick={() => save('draft')}>Save draft</button>
          <button type="button" className={btn} disabled={!!busy} onClick={() => save(form.status)}>Save product</button>
          {canTemplates && <button type="button" className={btn} disabled={!!busy} onClick={() => save(form.status === 'published' ? 'published' : form.status, { then: openStudio })}>Save and open SK Design Studio</button>}
          {can('products.publish') && <button type="button" className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-40" disabled={!!busy} onClick={() => save('published')}>{isPublished ? 'Save and keep published' : 'Publish product'}</button>}
        </div>
      </div>

      {picker === 'display-image' && <MediaPicker type="image" title="Add photos, mockups or samples" exclude={displayIds} onClose={() => setPicker(null)} onPick={a => { addDisplay(a, 'image'); setPicker(null); }} />}
      {picker === 'display-video' && <MediaPicker type="video" title="Add a product video" exclude={displayIds} onClose={() => setPicker(null)} onPick={a => { addDisplay(a, 'video'); setPicker(null); }} />}
      {picker === 'template' && <MediaPicker type="image" title="Add template artwork" exclude={form.templateMedia.map(t => t.assetUuid)} onClose={() => setPicker(null)} onPick={a => { addTemplate(a); setPicker(null); }} />}
      {variants && form.id && (
        <Suspense fallback={<p role="status">Opening variants…</p>}>
          <ProductMasterEditor product={{ _id: form.id, title: b.title }} onClose={() => { setVariants(false); load(); }} />
        </Suspense>
      )}
      {preview && <Preview form={form} shown={shown} categories={cats.categories} onClose={() => setPreview(false)} />}
    </div>
  );
}

function Preview({ form, shown, categories, onClose }) {
  const b = form.basic;
  const [index, setIndex] = useState(0);
  const cat = categories.find(c => String(c._id) === String(b.category))?.name;
  const live = form.status === 'published' && form.seo.slug;
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[1400] flex items-start justify-center overflow-y-auto bg-black/50 p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Product preview" className="w-full max-w-4xl rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm text-gray-500">Preview of unsaved changes — how customers will see this product</p>
          <button type="button" onClick={onClose} className="rounded-full bg-gray-100 px-3 py-1 text-sm" aria-label="Close preview">✕</button>
        </div>
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <div className="flex aspect-[4/5] items-center justify-center overflow-hidden rounded-2xl bg-gray-100">
              {shown[index] ? <img src={shown[index].url} alt={shown[index].alt || b.title} className="h-full w-full object-cover" /> : <span className="text-sm text-gray-500">No display image</span>}
            </div>
            {shown.length > 1 && <div className="mt-2 flex gap-2">{shown.map((m, i) => <button type="button" key={i} onClick={() => setIndex(i)} aria-label={'Image ' + (i + 1)} className={'h-14 w-14 overflow-hidden rounded-lg ring-2 ' + (i === index ? 'ring-violet-600' : 'ring-transparent')}><img src={thumb(m.url)} alt="" className="h-full w-full object-cover" /></button>)}</div>}
          </div>
          <div>
            {cat && <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">{cat}</p>}
            <h2 className="mt-1 text-2xl font-bold text-gray-900">{b.title || 'Product name'}</h2>
            {b.badge && <span className="mt-1 inline-block rounded bg-rose-100 px-2 text-xs font-bold text-rose-700">{b.badge}</span>}
            <p className="mt-2 text-xl font-semibold text-green-700">from {rupees(fromPrice(form))} <span className="text-sm font-normal text-gray-500">per piece</span></p>
            <p className="mt-3 whitespace-pre-line text-sm text-gray-700">{b.description || 'No description yet.'}</p>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              {b.size && <><dt className="text-gray-500">Size</dt><dd>{b.size}</dd></>}
              {b.material && <><dt className="text-gray-500">Material</dt><dd>{b.material}</dd></>}
              {b.customizationDetails && <><dt className="text-gray-500">Customisation</dt><dd>{b.customizationDetails}</dd></>}
            </dl>
            {b.quantityPricing.filter(t => t.minQty && t.price).length > 0 && (
              <table className="mt-3 w-full text-sm"><caption className="text-left text-xs text-gray-500">Quantity pricing</caption><tbody>
                {b.quantityPricing.filter(t => t.minQty && t.price).map((t, i) => <tr key={i} className="border-t"><td className="py-1">{t.minQty}{t.maxQty ? '–' + t.maxQty : '+'} pieces</td><td className="py-1 text-right">{rupees(t.price)} each</td></tr>)}
              </tbody></table>
            )}
            {live && <a className="mt-4 inline-block text-sm font-semibold text-violet-700 underline" href={'/products/' + form.seo.slug} target="_blank" rel="noopener noreferrer">Open the saved live page</a>}
          </div>
        </div>
      </div>
    </div>
  );
}
