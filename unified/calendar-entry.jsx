'use client';

import { useState } from 'react';
import { formatLabel, parseCentreLink } from '@/app/(calendar)/lib/formats.mjs';
import { calendarCard } from '@/lib/sk-catalogue-cards.mjs';
import { FaRegCalendarAlt } from 'react-icons/fa';
import { NativeDesignPin } from '@/shop/components/mobile/NativeDesignPin';
import { ProductCreator, ProductDetailLayout, RelatedDesignJump, RelatedDesigns } from '@/shop/components/mobile/ProductDetailLayout';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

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

  const current = calendarCard(product);
  const related = formats.map(calendarCard).filter(card => card.key !== current.key)
    .sort((a, b) => Number(b.title === current.title) - Number(a.title === current.title));

  return (
    <ProductDetailLayout visual={
      <div className="sk-pin-detail-visual">
        <div className={'sk-pin-calendar-cover sk-pin-calendar-cover--' + product.type}>
          <FaRegCalendarAlt aria-hidden="true" />
          <span>{current.title}</span>
          <small>{formatLabel(product.format)}</small>
        </div>
        {related.length > 0 && <RelatedDesignJump />}
      </div>
    } info={<>
      <ProductCreator category="Personalised calendars" />
      <h1>{current.title} · {formatLabel(product.format)}</h1>
      {unavailable && <p role="status">Calendar details are temporarily unavailable.</p>}
      {price !== undefined && (
        <div className="sk-pin-design-options">
          <label>Quantity
            <select value={quantity} onChange={event => setQuantity(Number(event.target.value))}>
              {product.packages.map(item => <option key={item.qty} value={item.qty}>{item.qty} calendars</option>)}
            </select>
          </label>
          <p aria-live="polite">Package price <strong>{currency.format(price)}</strong></p>
        </div>
      )}
      {isEmbedded && (
        <form className="sk-pin-design-options" onSubmit={openEditor}>
          <label>Private calendar link
            <input type="url" autoComplete="off" spellCheck={false} required value={centreLink}
              aria-invalid={Boolean(linkError)} onChange={event => { setCentreLink(event.target.value); setLinkError(''); }} />
          </label>
          {linkError && <p role="alert">{linkError}</p>}
          <button className="sk-pin-buy-primary" type="submit">Open centre editor</button>
        </form>
      )}
      <p>Use the private link sent by SK Digital to open your centre’s artwork and place an order.</p>
    </>}>
      {related.length > 0 && <RelatedDesigns>
        {related.map((card, index) => <NativeDesignPin key={card.key} card={card} index={index} />)}
      </RelatedDesigns>}
    </ProductDetailLayout>
  );
}
