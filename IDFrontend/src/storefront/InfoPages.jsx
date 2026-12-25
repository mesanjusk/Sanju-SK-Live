import Shell, { Crumbs } from './Shell';
import EnquiryForm from './client/EnquiryForm';
import PrivacyChoice from './client/PrivacyChoice';
import { WhatsApp } from './icons';
import { SHOP, waLink } from './lib.mjs';

const HELLO = 'Hello SANJU SK Digital,\n\nI would like a quotation.\n\nProduct:\nQuantity and size:\nNeeded by:\nDelivery Location:';
export function ContactPage({ config = {} }) {
  return (
    <Shell config={config} current="/contact"><div className="st-wrap st-service"><Crumbs trail={[{ name: 'Home', url: '/' }, { name: 'Contact us', url: '/contact' }]} />
      <header><h1>Contact us</h1><p>Send your question here, message us on WhatsApp, or come and see the cards at the showroom.</p></header>
      <div className="st-contact">
        <div className="st-ask"><EnquiryForm title="Send an enquiry" submit="Send enquiry" whatsapp={config.whatsapp} message={HELLO} /></div>
        <aside><h2>Showroom</h2><address>{SHOP.name}<br />{SHOP.street}<br />{SHOP.city}</address><p>{SHOP.hours}<br />{SHOP.closed}</p>
          <p className="st-actions"><a className="st-btn is-wa" href={waLink(config.whatsapp, HELLO)} target="_blank" rel="noopener noreferrer" data-wa=""><WhatsApp size={20} />WhatsApp</a><a className="st-btn is-line" href={'tel:' + SHOP.tel}>Call {SHOP.phone}</a></p>
          <ul><li><a href={SHOP.map} target="_blank" rel="noopener noreferrer">Directions on Google Maps</a></li><li><a href={'mailto:' + SHOP.email}>{SHOP.email}</a></li><li><a href={SHOP.instagram} target="_blank" rel="noopener noreferrer">Instagram</a></li></ul></aside>
      </div></div></Shell>
  );
}

export function OrderInfoPage({ config = {} }) {
  return (
    <Shell config={config} current="/order-information"><div className="st-wrap st-service"><Crumbs trail={[{ name: 'Home', url: '/' }, { name: 'Ordering and delivery', url: '/order-information' }]} />
      <header><h1>Ordering, delivery and privacy</h1></header>
      <div className="st-prose">
        <h2>Quotation and payment</h2>
        <p>Prices and totals on this website are estimates. Custom sizes, materials, quantity, GST and delivery charges are confirmed in the final written quotation, which may differ from the estimate. A request becomes an order only after you approve that quotation. You do not pay on this website; payment is agreed with the shop.</p>
        <h2>Artwork approval</h2>
        <p>We prepare a design proof where needed. Please check names, dates, spelling, colours and dimensions. Production begins after you approve the artwork and we confirm the job.</p>
        <h2>Delivery and collection</h2>
        <p>The method, delivery cost, area served and estimated completion date are confirmed for your order. You can ask to collect from our Gondia showroom. Delivery estimates depend on the product and carrier.</p>
        <h2>Changes, cancellations and refunds</h2>
        <p>Custom production may limit what can be changed after artwork approval or once printing begins. Ask for the cancellation and refund terms of your written quotation before you pay. Your rights under consumer law are not affected. We will review damaged or incorrectly supplied products with the order number and photos.</p>
        <h2>How we use your details</h2>
        <p>We collect your name, mobile number, delivery address and wording to answer your enquiry, prepare your order and tell you about its progress. Service providers may process payment, messaging, file storage or delivery information where that is needed. We send WhatsApp reminders only if you ticked the box for them.</p>
        <p>Links to your request, quotation and shared shortlist are private. Anyone who has a link can open it, so share it only with people you trust. You can stop sharing a shortlist at any time.</p>
        <section id="analytics-preferences" className="st-prose">
          <h2>Measuring visits</h2>
          <p>If you allow it, we count page views, product interest, searches, campaign sources and enquiry steps using random browser and session IDs, with broad device, browser and connection types. We do not store hardware identifiers, raw IP addresses, precise location or device fingerprints. These records expire after 180 days.</p>
          {(config.analytics?.ga4 || config.analytics?.googleAds || config.analytics?.metaPixel) && <p>If you allow it, {[config.analytics.ga4 && 'Google Analytics', config.analytics.googleAds && 'Google Ads', config.analytics.metaPixel && 'Meta'].filter(Boolean).join(', ')} also receive the page address and product viewed. They are never sent your name, number, wording or wedding date.</p>}
          <PrivacyChoice />
          <p>You can change this at any time. Declining also deletes what was linked to this browser.</p>
        </section>
        <h2>Questions or privacy requests</h2>
        <p>{SHOP.name}, {SHOP.street}, {SHOP.city}. <a href={'tel:' + SHOP.tel}>{SHOP.phone}</a>, <a href={'mailto:' + SHOP.email}>{SHOP.email}</a>.</p>
        <p><a href="/cart">See your requests</a>, or <a href="/track-order">track an older order</a> with its tracking key.</p>
      </div></div></Shell>
  );
}
