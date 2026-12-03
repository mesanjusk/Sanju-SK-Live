'use client';

import Link from 'next/link';
import { useState } from 'react';
import { formatLabel, parseCentreLink } from '../lib/formats.mjs';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const nameOf = type => type === 'wall' ? 'Wall calendar' : 'Table calendar';
const formatHref = ({ type, format }) => '/calendar?type=' + type + '&format=' + format;

export default function CalendarCatalogueProduct({ product, formats, isEmbedded, unavailable }) {
  const [quantity, setQuantity] = useState(product.packages[0]?.qty ?? '');
  const [centreLink, setCentreLink] = useState('');
  const [linkError, setLinkError] = useState('');
  const price = product.packages.find(item => item.qty === quantity)?.price;

  function openEditor(event) {
    event.preventDefault();
    const token = parseCentreLink(centreLink);
    if (!token) {
      setLinkError('Enter the private calendar link sent by SK Digital.');
      return;
    }
    const format = new URLSearchParams({ type: product.type, format: product.format });
    window.location.assign('/calendar/c/' + token + '?' + format);
  }

  return (
    <main className="shell">
      <div className="apphead"><Link href="/">← SK Digital catalogue</Link></div>
      <h1>Personalised calendars</h1>
      <nav aria-label="Calendar formats" className="apphead">
        {formats.map(option => (
          <Link
            key={option.type + option.format}
            href={formatHref(option)}
            aria-current={product.type === option.type && product.format === option.format ? 'page' : undefined}
          >
            {nameOf(option.type)} · {formatLabel(option.format)}
          </Link>
        ))}
      </nav>
      <div className="editor-layout">
        <section className="panel controls" aria-label="Calendar details">
          <h2>{nameOf(product.type)}</h2>
          <p>{formatLabel(product.format)}</p>
          {unavailable && <p role="status">Calendar details are temporarily unavailable.</p>}
          {price !== undefined && (
            <>
              <label>Quantity
                <select value={quantity} onChange={event => setQuantity(Number(event.target.value))}>
                  {product.packages.map(item => <option key={item.qty} value={item.qty}>{item.qty} calendars</option>)}
                </select>
              </label>
              <p aria-live="polite">Package price {currency.format(price)}</p>
            </>
          )}
          {isEmbedded && (
            <form className="controls" onSubmit={openEditor}>
              <label>Private calendar link
                <input type="url" autoComplete="off" spellCheck={false} required value={centreLink}
                  aria-invalid={Boolean(linkError)} onChange={event => { setCentreLink(event.target.value); setLinkError(''); }} />
              </label>
              {linkError && <p role="alert">{linkError}</p>}
              <button type="submit">Open centre editor</button>
            </form>
          )}
          <p>Use the private link sent by SK Digital to open your centre’s artwork and place an order.</p>
        </section>
        <section className="preview" aria-label="Calendar artwork">
          <div className={'calendar-placeholder ' + product.type + ' store-art-empty'}>
            Artwork is available in your private centre editor.
          </div>
        </section>
      </div>
    </main>
  );
}
