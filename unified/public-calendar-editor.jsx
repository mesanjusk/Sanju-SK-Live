'use client';

import { useEffect, useRef, useState } from 'react';
import { FaArrowLeft, FaPen } from 'react-icons/fa';
import { calendarCard } from '@/lib/sk-catalogue-cards.mjs';
import { calendarRows, dayLabels, monthLabels } from '@/app/(calendar)/lib/calendar.mjs';
import { formatLabel, sampleMonths, sideLabels } from '@/app/(calendar)/lib/formats.mjs';
import { calendarTextAppearance, calendarTextColours, calendarTextStyles, normalizeCalendarText, publicCalendarReview } from '@/app/(calendar)/lib/text-personalization.mjs';

const sections = ['Header', 'Footer'];
const blank = { name: '', address: '', phone: '' };

function Branding({ details, placeholder, appearance }) {
  return <><strong style={appearance}>{details.name || placeholder}</strong>
    <small style={appearance}>{[details.address, details.phone].filter(Boolean).join(' · ')}</small></>;
}

export default function PublicCalendarEditor({ product, year }) {
  const { title, href } = calendarCard(product);
  const [page, setPage] = useState(0);
  const [quantity, setQuantity] = useState(product.packages[0]?.qty ?? '');
  const [activeSection, setActiveSection] = useState('');
  const [details, setDetails] = useState({ Header: blank, Footer: blank });
  const [textStyles, setTextStyles] = useState(() => normalizeCalendarText());
  const pages = sideLabels(product.format);
  const months = sampleMonths(product.format, page);
  const selected = product.packages.find(item => item.qty === Number(quantity));
  const design = title + ' · ' + formatLabel(product.format);
  const preview = publicCalendarReview({ design, year, selected, details, textStyles });
  const [reviewedDraft, setReviewedDraft] = useState(null);
  const reviewHeading = useRef(null);
  const reviewKey = JSON.stringify([preview, details, textStyles]);
  const review = reviewedDraft?.key === reviewKey ? reviewedDraft.summary : null;
  useEffect(() => {
    if (review) reviewHeading.current?.focus();
    else if (reviewedDraft) setReviewedDraft(null);
  }, [review, reviewedDraft]);

  return <main className="sk-commerce-checkout sk-commerce-checkout-compact sk-personalise-checkout">
    <header className="sk-checkout-header">
      <a className="sk-pin-round-action" aria-label="Back to design" href={href}><FaArrowLeft /></a>
      <div><small>SK DIGITAL</small><h1>{design}</h1></div>
      <strong className="sk-public-calendar-year">{year}</strong>
    </header>
    <div className="sk-personalise-stage">
      {review && <section aria-labelledby="calendar-review-heading" className="sk-public-calendar-fields">
        <h2 id="calendar-review-heading" ref={reviewHeading} tabIndex={-1}>Review your calendar request</h2>
        <p>{review.design} · {review.year}</p>
        <p>{review.package ? `${review.package.qty} pcs · Package price: ${review.package.priceLabel}` : 'Quantity and price to be confirmed by SK Digital.'}</p>
        <p>Check your header and footer on each side of the sample below. This is not a print proof, placed order or payment.</p>
      </section>}
      <section className={'sk-public-calendar sk-public-calendar--' + product.type} aria-label="Calendar preview">
        <header><Branding details={details.Header} appearance={calendarTextAppearance(textStyles, 'header')} placeholder="Your name or business" /></header>
        <div className="sk-public-calendar-months" data-months={months.length}>
          {months.map(month => <table key={month}>
            <caption>{monthLabels('en')[month]} {year}</caption>
            <thead><tr>{dayLabels('en').map(day => <th key={day} scope="col">{day.slice(0, 3)}</th>)}</tr></thead>
            <tbody>{calendarRows(year, month).map((week, index) => <tr key={index}>
              {week.map((day, weekday) => <td key={weekday}>{day}</td>)}
            </tr>)}</tbody>
          </table>)}
        </div>
        {(details.Footer.name || details.Footer.address || details.Footer.phone) && <footer><Branding details={details.Footer} appearance={calendarTextAppearance(textStyles, 'footer')} /></footer>}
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
      {!review && <div className="sk-personalise-groups">{sections.map(section =>
        <button key={section} type="button" aria-expanded={activeSection === section}
          onClick={() => setActiveSection(activeSection === section ? '' : section)}>
          <FaPen aria-hidden="true" /> {section}
        </button>)}</div>}
      {!review && activeSection && <fieldset className="sk-public-calendar-fields">
        <legend>{activeSection}</legend>
        {[['name', 'Name', 100], ['address', 'Address', 180], ['phone', 'Phone', 30]].map(([key, label, limit]) =>
          <label key={key}>{label}<input maxLength={limit} type={key === 'phone' ? 'tel' : 'text'} value={details[activeSection][key]}
            onChange={event => {
              const value = event.target.value;
              setDetails(previous => ({ ...previous, [activeSection]: { ...previous[activeSection], [key]: value } }));
            }} /></label>)}
        {[['colour', 'Text colour', calendarTextColours], ['style', 'Text style', calendarTextStyles]].map(([key, label, options]) => {
          const zone = activeSection.toLowerCase();
          return <label key={key}>{label}<select value={textStyles[zone][key]}
            onChange={event => setTextStyles(previous => normalizeCalendarText({
              ...previous, [zone]: { ...previous[zone], [key]: event.target.value },
            }))}>
            {options.map(([value, title]) => <option key={value} value={value}>{title}</option>)}
          </select></label>;
        })}
      </fieldset>}
      {review && <section aria-label="WhatsApp message">
        <h3>Your WhatsApp message</h3>
        <p>Opening WhatsApp fills in this message, including any text shown below. Nothing is sent until you press Send there.</p>
        <p style={{whiteSpace: 'pre-line', overflowWrap: 'anywhere'}}>{review.message}</p>
      </section>}
    </div>
    <div className="sk-personalise-orderbar">
      <div className="sk-personalise-orderbar-inner">
        {!review && product.packages.length > 0 && <label className="sk-personalise-quantity">Quantity
          <select value={quantity} onChange={event => setQuantity(Number(event.target.value))}>
            {product.packages.map(item => <option key={item.qty} value={item.qty}>{item.qty} pcs</option>)}
          </select>
        </label>}
        {review ? <>
          <button type="button" className="sk-pin-round-action" aria-label="Back to editing" onClick={() => setReviewedDraft(null)}><FaArrowLeft /></button>
          <a className="sk-checkout-pay" target="_blank" rel="noopener noreferrer"
            href={'https://wa.me/919372333633?text=' + encodeURIComponent(review.message)}>Open WhatsApp</a>
        </> : <>
          <div className="sk-personalise-total" aria-live="polite"><span>Package</span><strong>{preview.package?.priceLabel ?? 'Quote'}</strong></div>
          <button className="sk-checkout-pay" type="button" onClick={() => setReviewedDraft({ key: reviewKey, summary: preview })}>Review request</button>
        </>}
      </div>
    </div>
  </main>;
}
