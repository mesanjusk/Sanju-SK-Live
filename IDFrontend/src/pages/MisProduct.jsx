import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SITE_META } from '../config/site';
import { fetchMisProduct, fetchMisQuote, priceLabel, rupees, whatsappLink } from '../components/mis/misCatalogueApi';

const SERVICES = [
  ['card', 'Cards'], ['design', 'Designing'], ['printing', 'Printing'],
  ['packing', 'Packing'], ['nameLabel', 'Name labels'],
];

// Product page with the live MIS rate calculator. All prices come from the server.
export default function MisProduct() {
  const { productUuid } = useParams();
  const [product, setProduct] = useState(undefined);
  const [qty, setQty] = useState(1);
  const [size, setSize] = useState({ width: '', height: '', sizeUnit: 'ft' });
  const [selected, setSelected] = useState(['card', 'design', 'printing', 'packing']);
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetchMisProduct(productUuid)
      .then((p) => { if (!active) return; setProduct(p); setQty(p?.kind === 'wedding_card' ? 100 : Math.max(1, p?.pricing?.minQty || 1)); })
      .catch(() => { if (active) setProduct(null); });
    return () => { active = false; };
  }, [productUuid]);

  useEffect(() => {
    if (!product) return undefined;
    const before = document.title;
    document.title = (product.details?.seoTitle || product.title) + ' | Sanju SK';
    return () => { document.title = before; };
  }, [product]);

  if (product === undefined) return <main className="mx-auto max-w-4xl p-4"><div className="h-64 animate-pulse rounded-2xl bg-gray-100" /></main>;
  if (!product) return <main className="mx-auto max-w-4xl p-4"><p>Product not found. <Link to="/catalogue" className="text-rose-700">Back to products</Link></p></main>;

  const sqft = product.pricing?.pricingType === 'per_sqft';
  const wedding = product.kind === 'wedding_card';

  const calculate = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setQuote(null);
    try {
      const body = { productUuid: product.productUuid, qty: Number(qty) };
      if (sqft) Object.assign(body, { width: Number(size.width), height: Number(size.height), sizeUnit: size.sizeUnit });
      if (wedding) Object.assign(body, { selected, nameLabelQty: Number(qty) });
      setQuote(await fetchMisQuote(body));
    } catch (err) {
      setError(err?.response?.data?.message || 'Price is temporarily unavailable. Please try again or ask us on WhatsApp.');
    } finally { setBusy(false); }
  };

  const enquiry = [
    `Hello, I'd like a quote for ${product.title}.`,
    `Quantity: ${qty}`,
    sqft && size.width && size.height ? `Size: ${size.width} x ${size.height} ${size.sizeUnit}` : '',
    quote ? `Website estimate: ${rupees(quote.total)}` : '',
    `Product ref: ${product.productUuid}`,
  ].filter(Boolean).join('\n');

  return (
    <main className="mx-auto grid max-w-5xl gap-6 p-4 md:grid-cols-2">
      <div>
        {product.images?.length
          ? product.images.map((src, i) => <img key={src} src={src} alt={product.imageAlts?.[i] || product.title} className="mb-3 w-full rounded-2xl" />)
          : <div className="flex aspect-[3/4] items-center justify-center rounded-2xl bg-gradient-to-br from-rose-100 to-amber-100 p-6 text-center text-2xl font-semibold text-gray-700">{product.title}<br /><span className="mt-2 block text-sm font-normal">Photo coming soon</span></div>}
      </div>
      <div>
        <Link to="/catalogue" className="text-sm text-rose-700">← All products</Link>
        <h1 className="mt-2 text-2xl font-bold">{product.title}</h1>
        {product.details?.badge && <span className="mt-1 inline-block rounded bg-rose-100 px-2 text-xs font-bold text-rose-700">{product.details.badge}</span>}
        <p className="mt-1 text-lg">{priceLabel(product)}</p>
        {product.details?.description && <p className="mt-3 whitespace-pre-line text-sm text-gray-700">{product.details.description}</p>}
        {(product.details?.size || product.details?.material || product.details?.customizationDetails) && (
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {product.details.size && <><dt className="text-gray-500">Size</dt><dd>{product.details.size}</dd></>}
            {product.details.material && <><dt className="text-gray-500">Material</dt><dd>{product.details.material}</dd></>}
            {product.details.customizationDetails && <><dt className="text-gray-500">Customisation</dt><dd>{product.details.customizationDetails}</dd></>}
          </dl>
        )}
        {(product.details?.youtubeUrl || product.details?.instagramUrl) && (
          <p className="mt-2 flex gap-4 text-sm">
            {product.details.youtubeUrl && <a href={product.details.youtubeUrl} target="_blank" rel="noopener noreferrer" className="text-rose-700 underline">Watch video</a>}
            {product.details.instagramUrl && <a href={product.details.instagramUrl} target="_blank" rel="noopener noreferrer" className="text-rose-700 underline">See on Instagram</a>}
          </p>
        )}
        {product.pricing?.minBillingSqft > 0 && <p className="text-sm text-gray-600">Minimum billing {product.pricing.minBillingSqft} sq ft per piece</p>}
        {product.pricing?.gstPercent > 0 && <p className="text-sm text-gray-600">GST {product.pricing.gstPercent}% extra</p>}

        {!product.priceOnRequest && (
          <form onSubmit={calculate} className="mt-4 space-y-3 rounded-2xl bg-gray-50 p-4">
            <h2 className="font-semibold">Rate calculator</h2>
            <label className="block text-sm">Quantity
              <input type="number" min={product.pricing?.minQty || 1} step="1" value={qty} onChange={(e) => setQty(e.target.value)}
                className="mt-1 w-full rounded-lg border px-3 py-2" required />
            </label>
            {sqft && (
              <div className="grid grid-cols-3 gap-2">
                <label className="text-sm">Width<input type="number" min="0" step="any" value={size.width} required
                  onChange={(e) => setSize({ ...size, width: e.target.value })} className="mt-1 w-full rounded-lg border px-2 py-2" /></label>
                <label className="text-sm">Height<input type="number" min="0" step="any" value={size.height} required
                  onChange={(e) => setSize({ ...size, height: e.target.value })} className="mt-1 w-full rounded-lg border px-2 py-2" /></label>
                <label className="text-sm">Unit<select value={size.sizeUnit} onChange={(e) => setSize({ ...size, sizeUnit: e.target.value })}
                  className="mt-1 w-full rounded-lg border px-2 py-2">{['ft', 'in', 'cm', 'mm'].map((u) => <option key={u}>{u}</option>)}</select></label>
              </div>
            )}
            {wedding && (
              <fieldset className="flex flex-wrap gap-3 text-sm"><legend className="mb-1">Include</legend>
                {SERVICES.map(([key, label]) => (
                  <label key={key} className="flex items-center gap-1">
                    <input type="checkbox" checked={selected.includes(key)}
                      onChange={(e) => setSelected(e.target.checked ? [...selected, key] : selected.filter((s) => s !== key))} />{label}
                  </label>
                ))}
              </fieldset>
            )}
            <button type="submit" disabled={busy} className="w-full rounded-full bg-gray-900 py-2 text-white">{busy ? 'Calculating…' : 'Calculate price'}</button>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {quote && (
              <div className="text-sm" role="status">
                {quote.lines.map((l) => (
                  <div key={l.label} className="flex justify-between"><span>{l.label} ({l.qty} × {rupees(l.rate)} {l.unit})</span><span>{rupees(l.total)}</span></div>
                ))}
                {quote.gst > 0 && <div className="flex justify-between"><span>GST {quote.gstPercent}%</span><span>{rupees(quote.gst)}</span></div>}
                <div className="mt-1 flex justify-between border-t pt-1 text-base font-semibold"><span>Total</span><span>{rupees(quote.total)}</span></div>
                <p className="mt-1 text-xs text-gray-500">Estimate from today's rates. Final price is confirmed on order.</p>
              </div>
            )}
          </form>
        )}
        <a href={whatsappLink(SITE_META.whatsappNumber, enquiry)} target="_blank" rel="noopener noreferrer"
          className="mt-4 block rounded-full bg-green-600 py-2 text-center font-medium text-white">
          {product.priceOnRequest ? 'Ask for price on WhatsApp' : 'Get this quote on WhatsApp'}
        </a>
      </div>
    </main>
  );
}
