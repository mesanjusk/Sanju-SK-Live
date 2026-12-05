'use client';

import { useState } from 'react';
import { FaArrowLeft, FaPen } from 'react-icons/fa';
import { calendarCard } from '@/lib/sk-catalogue-cards.mjs';
import { calendarRows, dayLabels, monthLabels } from '@/app/(calendar)/lib/calendar.mjs';
import { formatLabel, sampleMonths, sideLabels } from '@/app/(calendar)/lib/formats.mjs';

const sections = ['Header', 'Footer'];
const blank = { name: '', address: '', phone: '' };
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });

function Branding({ details, placeholder }) {
  return <><strong>{details.name || placeholder}</strong>
    <small>{[details.address, details.phone].filter(Boolean).join(' · ')}</small></>;
}

export default function PublicCalendarEditor({ product, year }) {
  const { title, href } = calendarCard(product);
  const [page, setPage] = useState(0);
  const [quantity, setQuantity] = useState(product.packages[0]?.qty ?? '');
  const [activeSection, setActiveSection] = useState('');
  const [details, setDetails] = useState({ Header: blank, Footer: blank });
  const [language, setLanguage] = useState('en');
  const pages = sideLabels(product.format);
  const months = sampleMonths(product.format, page);
  const selected = product.packages.find(item => item.qty === Number(quantity));
  const design = title + ' · ' + formatLabel(product.format);
  const message = [
    'Hi SK Digital, I would like to order a personalised calendar.',
    design + ' · ' + year,
    selected ? 'Quantity: ' + selected.qty + ' pcs · Package price: ' + rupees.format(selected.price) : 'Please send quantity and pricing options.',
    'Calendar language: ' + ({ en: 'English', hi: 'Hindi', mr: 'Marathi' })[language],
    ...sections.flatMap(section => {
      const entry = details[section];
      const lines = [entry.name, entry.address, entry.phone].map(value => value.trim()).filter(Boolean);
      return lines.length ? [section + ': ' + lines.join(' · ')] : [];
    }),
  ].join('\n');

  return <main className="sk-commerce-checkout sk-commerce-checkout-compact sk-personalise-checkout">
    <header className="sk-checkout-header">
      <a className="sk-pin-round-action" aria-label="Back to design" href={href}><FaArrowLeft /></a>
      <div><small>SK DIGITAL</small><h1>{design}</h1></div>
      <strong className="sk-public-calendar-year">{year}</strong>
    </header>
    <div className="sk-personalise-stage">
      <section className={'sk-public-calendar sk-public-calendar--' + product.type} aria-label="Calendar preview">
        <header><Branding details={details.Header} placeholder="Your name or business" /></header>
        <div className="sk-public-calendar-months" data-months={months.length}>
          {months.map(month => <table key={month}>
            <caption>{monthLabels(language)[month]} {year}</caption>
            <thead><tr>{dayLabels(language).map(day => <th key={day} scope="col">{day.slice(0, 3)}</th>)}</tr></thead>
            <tbody>{calendarRows(year, month).map((week, index) => <tr key={index}>
              {week.map((day, weekday) => <td key={weekday}>{day}</td>)}
            </tr>)}</tbody>
          </table>)}
        </div>
        {(details.Footer.name || details.Footer.address || details.Footer.phone) && <footer><Branding details={details.Footer} /></footer>}
      </section>
      <div className="sk-personalise-nav">
        <button type="button" aria-label="Previous calendar page" onClick={() => setPage((page + pages.length - 1) % pages.length)}>‹</button>
        <select aria-label="Calendar page" value={page} onChange={event => setPage(Number(event.target.value))}>
          {pages.map((label, index) => <option key={label} value={index}>{label}</option>)}
        </select>
        <button type="button" aria-label="Next calendar page" onClick={() => setPage((page + 1) % pages.length)}>›</button>
      </div>
      <div className="sk-personalise-dots">{pages.map((label, index) =>
        <button key={label} type="button" aria-label={label} aria-pressed={index === page} onClick={() => setPage(index)} />)}</div>
      <div className="sk-personalise-groups">{sections.map(section =>
        <button key={section} type="button" aria-expanded={activeSection === section}
          onClick={() => setActiveSection(activeSection === section ? '' : section)}>
          <FaPen aria-hidden="true" /> {section}
        </button>)}</div>
      {activeSection && <fieldset className="sk-public-calendar-fields">
        <legend>{activeSection}</legend>
        {[['name', 'Name', 100], ['address', 'Address', 180], ['phone', 'Phone', 30]].map(([key, label, limit]) =>
          <label key={key}>{label}<input maxLength={limit} type={key === 'phone' ? 'tel' : 'text'} value={details[activeSection][key]}
            onChange={event => {
              const value = event.target.value;
              setDetails(previous => ({ ...previous, [activeSection]: { ...previous[activeSection], [key]: value } }));
            }} /></label>)}
      </fieldset>}
      <label className="sk-public-calendar-language">Calendar language
        <select value={language} onChange={event => setLanguage(event.target.value)}>
          <option value="en">English</option><option value="hi">Hindi</option><option value="mr">Marathi</option>
        </select>
      </label>
    </div>
    <div className="sk-personalise-orderbar">
      <div className="sk-personalise-orderbar-inner">
        {product.packages.length > 0 && <label className="sk-personalise-quantity">Quantity
          <select value={quantity} onChange={event => setQuantity(Number(event.target.value))}>
            {product.packages.map(item => <option key={item.qty} value={item.qty}>{item.qty} pcs</option>)}
          </select>
        </label>}
        <div className="sk-personalise-total" aria-live="polite"><span>Total</span><strong>{selected ? rupees.format(selected.price) : 'Quote'}</strong></div>
        <a className="sk-checkout-pay" target="_blank" rel="noopener noreferrer"
          href={'https://wa.me/919372333633?text=' + encodeURIComponent(message)}>Order on WhatsApp</a>
      </div>
    </div>
  </main>;
}
