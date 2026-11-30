'use client';

import { useState } from 'react';
import { Preview } from './editor';
import { emptyDetails } from '../lib/calendar.mjs';
import { sideLabels, formatLabel } from '../lib/formats.mjs';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const nameOf = type => type === 'wall' ? 'Wall calendar' : 'Table calendar';
const previewFormats = ['table', 'wall'].flatMap(type => ['3', '6'].map(format => ({ type, format })));

export default function CalendarPreviewEditor({ product, formats = previewFormats }) {
  const [name, setName] = useState('Your business name');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [month, setMonth] = useState(0);
  const [quantity, setQuantity] = useState(product.packages[0]?.qty ?? '');
  const price = product.packages.find(item => item.qty === quantity)?.price;

  return (
    <main className="shell">
      <div className="apphead"><a href="/">← SK Digital catalogue</a></div>
      <h1>Personalised calendars</h1>
      <p className="hint">Preview your layout. Use your existing private centre link to save a design or place an order.</p>
      <nav aria-label="Calendar formats" className="apphead">
        {formats.map(({ type, format }) => (
          <a
            key={type + format}
            href={'/calendar?type=' + type + '&format=' + format}
            aria-current={product.type === type && product.format === format ? 'page' : undefined}
          >
            {nameOf(type)} · {formatLabel(format)}
          </a>
        ))}
      </nav>
      <div className="editor-layout">
        <section className="panel controls" aria-label="Calendar details">
          <label>Business / centre name<input value={name} maxLength={100} onChange={event => setName(event.target.value)} /></label>
          <label>Address<input value={address} maxLength={180} onChange={event => setAddress(event.target.value)} /></label>
          <label>Phone<input value={phone} maxLength={60} onChange={event => setPhone(event.target.value)} /></label>
          <label>Preview side
            <select value={month} onChange={event => setMonth(Number(event.target.value))}>
              {sideLabels(product.format).map((label, index) => <option key={label} value={index}>{label}</option>)}
            </select>
          </label>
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
        </section>
        <section className="preview" aria-label="Live calendar preview">
          <Preview
            d={{ ...emptyDetails, centerName: name, address, phone }}
            year={2027}
            month={month}
            type={product.type}
            format={product.format}
          />
        </section>
      </div>
    </main>
  );
}
