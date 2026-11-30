import { useEffect, useState } from 'react';

const emptyCatalogue = { categories: [], cards: [] };
const categories = [
  { _id: 'sk-native-calendars', name: 'Calendars', catalogueSource: 'calendar' },
  { _id: 'sk-native-digital-invitations', name: 'Digital invitations', catalogueSource: 'invitation' },
];

function formatCatalogue({ calendars, themes }) {
  const cards = [
    ...calendars.map(calendar => ({
      key: calendar.type + calendar.format,
      source: 'calendar',
      title: (calendar.type === 'table' ? 'Table' : 'Wall') + ' calendar',
      subtitle: calendar.format + '-page front & back',
      price: calendar.packages[0]?.price,
      href: '/calendar?type=' + calendar.type + '&format=' + calendar.format,
    })),
    ...themes.map(theme => ({
      key: theme.id,
      source: 'invitation',
      title: theme.name,
      subtitle: 'Digital invitation · ' + theme.category,
      keywords: theme.category,
      image: theme.image,
      href: '/invitations/design/' + encodeURIComponent(theme.id),
    })),
  ];
  return { cards, categories: categories.filter(category =>
    cards.some(card => card.source === category.catalogueSource)) };
}

export function useSupplementalCatalogue() {
  const [catalogue, setCatalogue] = useState(emptyCatalogue);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/sk-unified/catalogue', { cache: 'no-store', signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (data && !controller.signal.aborted) setCatalogue(formatCatalogue(data)); })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return catalogue;
}

export default function SupplementalCatalogue({ cards, category, showAll }) {
  if (!cards.length) return null;
  const title = category?.name ?? 'Calendars & digital invitations';
  return (
    <section aria-label={title} style={{ padding: '8px 0 18px' }}>
      <div className="sk-pin-feed-heading">
        <h2>{title}</h2>
        {category && <span>{cards.length} designs</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(135px,1fr))', gap: 10 }}>
        {(showAll ? cards : cards.slice(0, 12)).map(card => (
          <a key={card.key} href={card.href} style={{
            color: '#262626', background: '#fff', borderRadius: 14, overflow: 'hidden',
            border: '1px solid #ddd', textDecoration: 'none',
          }}>
            {card.image ? (
              <img src={card.image} alt="" loading="lazy" style={{ width: '100%', height: 130, objectFit: 'cover' }} />
            ) : (
              <div aria-hidden style={{ height: 100, display: 'grid', placeItems: 'center', background: '#f2eaf8', fontSize: 36 }}>
                {card.source === 'calendar' ? '▦' : '✉'}
              </div>
            )}
            <div style={{ padding: 10 }}>
              <strong>{card.title}</strong>
              <div style={{ fontSize: 12, color: '#555' }}>{card.subtitle}</div>
              {card.price && <small>From ₹{card.price.toLocaleString('en-IN')}</small>}
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
