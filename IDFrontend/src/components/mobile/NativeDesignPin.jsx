'use client';

import { FaRegCalendarAlt } from 'react-icons/fa';

export function NativeDesignPin({card,index}){
  return (
    <article className={'sk-pin-card sk-pin-shape-' + (index % 5)}>
      <div className="sk-pin-cover-wrap">
        <a href={card.href} className="sk-pin-cover" aria-label={'Open '+card.title}>
          {card.image ? <span className="sk-pin-image-frame is-loaded"><img src={card.image} alt={card.title} loading={index<3?'eager':'lazy'} decoding="async" width="480" height="600"/></span> :
            card.source === 'calendar' ? <span className="sk-pin-calendar-cover">
              <FaRegCalendarAlt aria-hidden="true" />
              <span>{card.title}</span>
              <small>{card.subtitle}</small>
            </span> : <span className="sk-pin-image-unavailable">{card.source === 'wedding-pdf' ? 'Wedding PDF' : 'Digital invitation'}</span>}
        </a>
      </div>
      <div className="sk-pin-under">
        <div className="sk-pin-card-text">
          <a href={card.href} className="sk-pin-card-title">{card.title}</a>
          <small>{card.subtitle}</small>
        </div>
        <a href={card.href} className="sk-pin-card-unit-price" aria-label={'View design '+card.title}>
          <strong className="sk-pin-ask-price">{card.actionLabel || 'View'}</strong>
        </a>
      </div>
    </article>
  );
}
