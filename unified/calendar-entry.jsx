'use client';

import { formatLabel } from '@/app/(calendar)/lib/formats.mjs';
import { calendarCard } from '@/lib/sk-catalogue-cards.mjs';
import { FaRegCalendarAlt } from 'react-icons/fa';
import { NativeDesignPin } from '@/shop/components/mobile/NativeDesignPin';
import { ProductCreator, ProductDetailLayout, RelatedDesignJump, RelatedDesigns } from '@/shop/components/mobile/ProductDetailLayout';

export default function CalendarCatalogueProduct({ product, formats, unavailable }) {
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
      {!unavailable && <>
        <p>Change the header and footer text, preview your calendar, then order.</p>
        <div className="sk-pin-commerce-actions">
          <a className="sk-pin-buy-primary" href={current.href + '&edit=1'}>Live edit text</a>
        </div>
      </>}
    </>}>
      {related.length > 0 && <RelatedDesigns>
        {related.map((card, index) => <NativeDesignPin key={card.key} card={card} index={index} />)}
      </RelatedDesigns>}
    </ProductDetailLayout>
  );
}
