'use client';

import { FaArrowLeft, FaMagic } from 'react-icons/fa';

export function ProductDetailLayout({ onBack, actions, visual, info, children }) {
  return (
    <main className="sk-pinterest-home sk-pin-detail-page sk-public-site">
      <header className="sk-pin-detail-head">
        {onBack
          ? <button type="button" className="sk-pin-round-action" aria-label="Back to designs" onClick={onBack}><FaArrowLeft /></button>
          : <a href="/" className="sk-pin-round-action" aria-label="Back to designs"><FaArrowLeft /></a>}
        <span className="sk-pin-detail-seller">SANJU SK Digital · Gondia</span>
        {actions && <div className="sk-pin-detail-actions">{actions}</div>}
      </header>
      <div className="sk-pin-detail-grid">
        <div>{visual}</div>
        <section className="sk-pin-detail-info">{info}</section>
      </div>
      {children}
    </main>
  );
}

export function ProductCreator({ category }) {
  return (
    <div className="sk-pin-creator">
      <img src="/images/sk-digital-final.svg" alt="" width="33" height="33" />
      <span>SANJU SK Digital <small>{category}</small></span>
    </div>
  );
}

export function RelatedDesignJump() {
  return (
    <button type="button" className="sk-pin-related-jump" aria-label="Explore visually similar designs"
      onClick={() => document.getElementById('sk-pin-related-heading')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
      <FaMagic aria-hidden="true" />
    </button>
  );
}

export function RelatedDesigns({ children }) {
  return (
    <section className="sk-pin-detail-related" aria-labelledby="sk-pin-related-heading">
      <h2 id="sk-pin-related-heading">More ideas like this</h2>
      <div className="sk-pin-masonry">{children}</div>
    </section>
  );
}
