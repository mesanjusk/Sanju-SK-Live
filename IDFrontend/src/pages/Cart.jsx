import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaChevronDown, FaChevronUp, FaPen, FaTimes, FaTrashAlt, FaWhatsapp } from 'react-icons/fa';
import { SITE_META } from '../config/site';
import { rupees, websitePrice, whatsappLink } from '../components/mis/misCatalogueApi';
import StoreHeader, { StoreDock } from '../components/store/StoreHeader';
import { newAttemptId, shopApi, shopMessage } from '../components/store/shopApi';
import '../components/store/store.css';

const optionText = (o, addons = []) => [
  o.width ? `${o.width} × ${o.height} ${o.sizeUnit}` : '',
  // "Matte" says enough; "With" needs its name: "Doori: With".
  ...addons.map((a) => { const own = a.replace(/^[^:]+:\s*/, ''); return /^(with|without|yes|no)$/i.test(own) ? a : own; }),
  `Qty ${Number(o.qty).toLocaleString('en-IN')}`,
].filter(Boolean).join(' · ');

const printText = (p) => {
  if (!p) return '';
  const words = Object.values(p.fields || {}).filter((v) => v?.trim());
  if (words.length) return 'Wording: ' + words.slice(0, 2).join(' · ') + (words.length > 2 ? ' …' : '');
  return p.layout?.some((b) => b.t) ? 'Your design is saved' : '';
};

const longDate = (day) => new Date(day + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
const websiteText = (site) => [site.names, site.date && longDate(site.date)].filter(Boolean).join(', ');

function Line({ item, onRemove, busy }) {
  const { product, options, price, website } = item;
  const details = website ? websiteText(website) : printText(item.print);
  return (
    <li className="sk-cart-line">
      <Link to={`/catalogue/${product.productUuid}${item.design?.designUuid ? '?design=' + item.design.designUuid : ''}`} className="sk-cart-thumb">
        {product.image ? <img src={product.image.replace('/image/upload/', '/image/upload/c_fill,w_200,h_200,q_auto,f_auto/')} alt="" /> : <span>{product.title.slice(0, 1)}</span>}
      </Link>
      <div className="sk-cart-body">
        <h3>{product.title}</h3>
        {item.design && <p>{item.design.designUuid ? 'Design: ' : ''}{item.design.label}</p>}
        {!website && <p className="sk-muted">{optionText(options, price?.addons)}</p>}
        <p className={details ? 'sk-cart-print' : 'sk-cart-print is-empty'}>{details || (website ? 'Add your names, date and photos' : 'Add your wording in the print studio')}</p>
        <div className="sk-cart-line-actions">
          {website
            ? website.editUrl && <a href={website.editUrl} className="sk-store-btn small"><FaPen aria-hidden="true" /> Edit</a>
            : <Link to={`/cart/${item.cartItemUuid}/studio`} className="sk-store-btn small"><FaPen aria-hidden="true" /> Edit</Link>}
          <button type="button" className="sk-store-btn small ghost" disabled={busy} onClick={() => onRemove(item)} aria-label={`Remove ${product.title}`}><FaTrashAlt aria-hidden="true" /></button>
        </div>
      </div>
      <div className="sk-cart-price">
        {price.total != null ? <strong>{website ? websitePrice(price.total) : rupees(price.total)}</strong>
          : price.priceOnRequest ? <span className="is-ask">Price to confirm</span>
            : <span className="sk-error">{price.error || 'Unavailable'}</span>}
      </div>
    </li>
  );
}

// Cart: lines can be edited in the print studio, then confirmed as one order.
// Until the customer registers, the cart belongs to this browser only.
export default function Cart() {
  const [cart, setCart] = useState(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [contact, setContact] = useState({ name: '', mobile: '', notes: '' });
  const [done, setDone] = useState(null);
  // Order details (total, name, mobile, notes) open as a popup from the footer.
  const [sheet, setSheet] = useState(false);
  const attempt = useRef(newAttemptId());

  const load = useCallback(() => {
    setError('');
    return shopApi.cart().then(setCart).catch((err) => { setCart(null); setError(shopMessage(err, 'Your cart could not be loaded.')); });
  }, []);
  useEffect(() => { load(); }, [load]);

  const remove = async (item) => {
    setBusy(true);
    try { await shopApi.remove(item.cartItemUuid); await load(); } catch (err) { setError(shopMessage(err)); } finally { setBusy(false); }
  };

  const confirm = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    const body = { attemptId: attempt.current, notes: contact.notes };
    if (!cart.customer && (contact.name.trim() || contact.mobile.trim())) Object.assign(body, { name: contact.name, mobile: contact.mobile });
    try {
      const result = await shopApi.confirm(body);
      setDone({ ...result, free });
      setSheet(false);
      attempt.current = newAttemptId();
      await load();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(shopMessage(err, 'Your order could not be confirmed. Nothing was charged; please try again.'));
      setSheet(true);
    } finally { setBusy(false); }
  };

  const register = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await shopApi.register({ name: contact.name, mobile: contact.mobile }); await load(); } catch (err) { setError(shopMessage(err)); } finally { setBusy(false); }
  };

  // Only wedding websites, and they are free: there is no price to talk about.
  const free = Boolean(cart?.items?.length) && cart.items.every((i) => i.website && i.price.total === 0);

  return (
    <div className="sk-store">
      <StoreHeader />
      <main className="sk-store-main sk-cart">
        <h1>Your cart</h1>
        {done && (
          <section className="sk-cart-done" role="status">
            <h2>Order confirmed</h2>
            <p>Your order number is <strong>{done.orderNumber}</strong>.</p>
            <p className="sk-muted">{done.needsQuote ? 'We will confirm prices for the marked items. ' : ''}{done.free ? 'Send it to us on WhatsApp. We check your website, publish it and send you the link.' : 'Send it to us on WhatsApp so our studio can start. No payment now.'}</p>
            <a className="sk-store-btn primary" href={whatsappLink(SITE_META.whatsappNumber, done.whatsappText)} target="_blank" rel="noopener noreferrer"><FaWhatsapp aria-hidden="true" /> Send on WhatsApp</a>
          </section>
        )}
        {cart === undefined && <div className="sk-store-skeleton" style={{ height: 220 }} aria-busy="true" />}
        {cart === null && <div className="sk-store-empty"><p>{error}</p><button type="button" className="sk-store-btn" onClick={load}>Try again</button></div>}
        {cart && (
          <>
            {!cart.items.length && !done && (
              <div className="sk-store-empty"><p>Your cart is empty.</p><Link to="/catalogue" className="sk-store-btn primary">Browse products</Link></div>
            )}
            {cart.items.length > 0 && (
              <div className="sk-cart-grid">
                <ul className="sk-cart-lines" aria-label="Items in your cart">
                  {cart.items.map((item) => <Line key={item.cartItemUuid} item={item} onRemove={remove} busy={busy} />)}
                </ul>
              </div>
            )}
            {!cart.customer && !cart.items.length && cart.orders.length > 0 && (
              <form className="sk-cart-register" onSubmit={register}>
                <h2>Save your orders to your mobile number</h2>
                <div className="sk-cart-register-row">
                  <input value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} placeholder="Your name" aria-label="Your name" autoComplete="name" />
                  <input value={contact.mobile} onChange={(e) => setContact({ ...contact, mobile: e.target.value })} placeholder="10-digit mobile" aria-label="Mobile number" inputMode="tel" autoComplete="tel" />
                  <button type="submit" className="sk-store-btn" disabled={busy}>Save</button>
                </div>
              </form>
            )}
            {cart.orders.length > 0 && (
              <section className="sk-cart-orders" aria-label="Your orders">
                <h2>Your orders</h2>
                <ul>
                  {cart.orders.map((o) => (
                    <li key={o.orderNumber}><strong>{o.orderNumber}</strong><span>{o.lineCount} item{o.lineCount === 1 ? '' : 's'}</span><span>{o.free ? 'Free' : o.estimate ? rupees(o.estimate) : 'Price to confirm'}</span><span className="sk-muted">{new Date(o.createdAt).toLocaleDateString('en-IN')}</span></li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
      {cart?.items?.length > 0 ? (
        <>
          {/* Popup with the estimated total and contact details. It stays in the page
              when closed so the footer's Confirm button can still submit it. */}
          <div className={'sk-cart-sheet' + (sheet ? ' is-open' : '')} id="sk-cart-sheet" role="dialog" aria-modal="true" aria-labelledby="sk-cart-sheet-title"
            onClick={(e) => e.target === e.currentTarget && setSheet(false)}>
            <form id="sk-cart-confirm" className="sk-cart-summary" onSubmit={confirm}>
              <div className="sk-cart-sheet-head"><h2 id="sk-cart-sheet-title">Order details</h2><button type="button" className="sk-ed-close" onClick={() => setSheet(false)} aria-label="Close order details"><FaTimes aria-hidden="true" /></button></div>
              <div className="sk-cart-total"><span>{free ? 'Total' : 'Estimated total'}</span><strong>{free ? 'Free' : rupees(cart.subtotal)}</strong></div>
              {cart.needsQuote && <p className="sk-muted">Plus items we will price for you.</p>}
              {cart.customer
                ? <p className="sk-cart-who">Ordering as <strong>{cart.customer.name}</strong> ({cart.customer.mobile})</p>
                : (
                  <>
                    <label className="sk-store-field">Your name<input value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} autoComplete="name" /></label>
                    <label className="sk-store-field">Mobile number<input value={contact.mobile} onChange={(e) => setContact({ ...contact, mobile: e.target.value })} inputMode="tel" autoComplete="tel" placeholder="10-digit mobile" /></label>
                    <p className="sk-muted">Optional now. Add it so we can call you, or send your order on WhatsApp after confirming.</p>
                  </>
                )}
              <label className="sk-store-field">Notes (optional)<textarea rows={2} maxLength={1000} value={contact.notes} onChange={(e) => setContact({ ...contact, notes: e.target.value })} placeholder="Deadline, delivery or pickup…" /></label>
              {error && <p role="alert" className="sk-error">{error}</p>}
              <p className="sk-muted">{free ? 'We check your website before it goes live, then send you the link.' : 'No payment now. Our studio confirms the final price and delivery date with you.'}</p>
            </form>
          </div>
          {/* Fixed footer like other shopping apps: quantity (opens order details), amount, Confirm. */}
          <footer className="sk-cart-footer" aria-label="Confirm your order">
            <div className="sk-cart-footer-inner">
              <button type="button" className="sk-cart-footer-sum" aria-expanded={sheet} aria-controls="sk-cart-sheet" onClick={() => setSheet((v) => !v)}>
                <span className="sk-muted">{cart.items.length === 1 ? `Qty ${totalQty(cart.items).toLocaleString('en-IN')}` : `${cart.items.length} items`}
                  <span className="sk-cart-footer-arrow" aria-hidden="true">{sheet ? <FaChevronDown /> : <FaChevronUp />}</span></span>
                <strong>{free ? 'Free' : rupees(cart.subtotal)}{cart.needsQuote ? ' +' : ''}</strong>
                <span className="sk-visually-hidden">{sheet ? 'Hide order details' : 'Show order details'}</span>
              </button>
              <button type="submit" form="sk-cart-confirm" className="sk-store-btn primary" disabled={busy}>{busy ? 'Confirming…' : 'Confirm order'}</button>
            </div>
          </footer>
        </>
      ) : <StoreDock />}
    </div>
  );
}

const totalQty = (items) => items.reduce((s, i) => s + (Number(i.options?.qty) || 0), 0);
