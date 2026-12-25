// Header, footer and phone navigation around every shop page.
import { Bag, Cards, Heart, Home, Search, WhatsApp } from './icons';
import { SHOP, waLink } from './lib.mjs';
import { CartCount, PageTools, SavedCount } from './client/Chrome';

const NAV = [['/shop/wedding-cards', 'Wedding cards'], ['/digital-wedding-invitations', 'Digital invitations'], ['/wedding-packages', 'Packages'], ['/catalogue', 'All products']];

export function Logo() {
  return <a href="/" className="st-logo" aria-label="SANJU SK Digital, home"><img src="/images/sk-digital-final.svg" width="55" height="40" alt="" /><span>SANJU SK Digital<small>Mahi Creation, Gondia</small></span></a>;
}

export default function Shell({ children, config = {}, current = '', query = '', announcement, bar = true, dark }) {
  const wa = waLink(config.whatsapp, 'Hello SANJU SK Digital, I would like to know more about your wedding cards.');
  return (
    <div className={'st' + (bar ? ' has-bar' : '')}>
      <a className="st-skip" href="#main">Skip to content</a>
      {announcement && <p className="st-announce">{announcement.link ? <a href={announcement.link}>{announcement.text}</a> : announcement.text}</p>}
      <header className={'st-header' + (dark ? ' is-dark' : '')}>
        <div className="st-wrap st-header-in">
          <Logo />
          <nav className="st-nav" aria-label="Main">{NAV.map(([url, label]) => <a key={url} href={url} aria-current={current === url ? 'page' : undefined}>{label}</a>)}</nav>
          <form className="st-search" role="search" action="/catalogue" method="get">
            <label className="st-sr" htmlFor="st-q">Search cards by number, language or style</label>
            <input id="st-q" name="q" type="search" defaultValue={query} placeholder="Card number or style" enterKeyHint="search" maxLength={80} />
            <button type="submit" aria-label="Search"><Search /></button>
          </form>
          <a className="st-icon" href="/shortlist"><Heart /><span className="st-sr">Shortlist</span><SavedCount /></a>
          <a className="st-icon" href="/cart"><Bag /><span className="st-sr">Cart</span><CartCount /></a>
        </div>
      </header>
      <main id="main">{children}</main>
      <Footer config={config} />
      {bar && (
        <nav className="st-bar" aria-label="Quick links">
          <a href="/" aria-current={current === '/' ? 'page' : undefined}><Home />Home</a>
          <a href="/shop/wedding-cards" aria-current={current === '/shop/wedding-cards' ? 'page' : undefined}><Cards />Cards</a>
          <a href="/shortlist" aria-current={current === '/shortlist' ? 'page' : undefined}><span><Heart /><SavedCount /></span>Shortlist</a>
          <a href="/cart" aria-current={current === '/cart' ? 'page' : undefined}><span><Bag /><CartCount /></span>Cart</a>
          <a href={wa} target="_blank" rel="noopener noreferrer" data-wa=""><WhatsApp />WhatsApp</a>
        </nav>
      )}
      <PageTools config={config} />
    </div>
  );
}

const FOOT = [
  ['Wedding', [['/shop/wedding-cards', 'All wedding cards'], ['/budget-wedding-cards', 'Budget cards'], ['/premium-wedding-cards', 'Premium cards'], ['/marathi-wedding-cards', 'Marathi wording'], ['/hindi-wedding-cards', 'Hindi wording'], ['/digital-wedding-invitations', 'Digital invitations'], ['/wedding-invitation-pdf', 'PDF invitations'], ['/wedding-packages', 'Packages']]],
  ['Other printing', [['/visiting-card-printing-gondia', 'Visiting cards'], ['/flex-banner-printing-gondia', 'Flex and banners'], ['/3d-led-sign-boards-gondia', 'Acrylic and LED signs'], ['/custom-trophies-awards-gondia', 'Trophies and mementos'], ['/corporate-gifting-gondia', 'Corporate gifts'], ['/calendar', 'Calendars']]],
  ['Help', [['/wedding-card-printing-gondia', 'How we print your cards'], ['/order-information', 'Ordering and delivery'], ['/order-information#analytics-preferences', 'Privacy choices'], ['/contact', 'Contact us'], ['/cart', 'Your requests']]],
];
function Footer({ config }) {
  return (
    <footer className="st-footer">
      <div className="st-wrap st-footer-in">
        <div>
          <p className="st-footer-name">{SHOP.name}</p>
          <address>{SHOP.street}<br />{SHOP.city}</address>
          <p>{SHOP.hours}<br />{SHOP.closed}</p>
          <p className="st-footer-links"><a href={'tel:' + SHOP.tel}>{SHOP.phone}</a><a href={waLink(config.whatsapp)} target="_blank" rel="noopener noreferrer" data-wa="">WhatsApp</a><a href={SHOP.map} target="_blank" rel="noopener noreferrer">Directions</a><a href={SHOP.instagram} target="_blank" rel="noopener noreferrer">Instagram</a></p>
        </div>
        {FOOT.map(([title, links]) => <nav key={title} aria-label={title}><h2>{title}</h2><ul>{links.map(([url, label]) => <li key={url}><a href={url}>{label}</a></li>)}</ul></nav>)}
      </div>
    </footer>
  );
}

export const Crumbs = ({ trail }) => (
  <nav className="st-crumbs" aria-label="You are here"><ol>{trail.map((t, i) => <li key={t.url}>{i < trail.length - 1 ? <a href={t.url}>{t.name}</a> : <span aria-current="page">{t.name}</span>}</li>)}</ol></nav>
);
export const Faqs = ({ items, title = 'Questions customers ask', id }) => items?.length > 0 && (
  <section className="st-section" aria-labelledby={id || 'st-faq'}><h2 id={id || 'st-faq'}>{title}</h2><div className="st-faqs">{items.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}</div></section>
);
/** Shown when the catalogue cannot be read. The shop can still be reached. */
export const Offline = ({ what = 'The catalogue' }) => (
  <div className="st-wrap st-empty"><h1>{what} is taking longer than usual</h1><p>Reload in a moment, or send us what you are looking for on WhatsApp.</p><p className="st-actions"><a className="st-btn" href="">Reload</a><a className="st-btn is-line" href={waLink('')} target="_blank" rel="noopener noreferrer"><WhatsApp size={20} />WhatsApp</a></p></div>
);
