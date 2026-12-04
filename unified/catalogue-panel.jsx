import { useEffect, useState } from 'react';

const categories = [
  { _id: 'sk-native-calendars', name: 'Calendars', catalogueSource: 'calendar' },
  { _id: 'sk-native-digital-invitations', name: 'Digital invitations', catalogueSource: 'invitation' },
];

const sectionCards = [
  { key: 'calendar-section', source: 'calendar', title: 'Personalised calendars', subtitle: 'Table and wall calendars', href: '/calendar' },
  { key: 'invitation-section', source: 'invitation', title: 'Digital invitations', subtitle: 'Browse templates and create an invitation', href: '/invitations' },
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
  return {
    categories,
    cards: [...cards, ...sectionCards.filter(section => !cards.some(card => card.source === section.source))],
  };
}

export function useSupplementalCatalogue() {
  const [catalogue, setCatalogue] = useState(() => formatCatalogue({ calendars: [], themes: [] }));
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
