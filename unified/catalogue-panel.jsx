import { calendarCard, invitationCard, weddingPdfCard } from '@/lib/sk-catalogue-cards.mjs';
import { useEffect, useState } from 'react';

const categories = [
  { _id: 'sk-native-wedding-pdfs', name: 'Wedding PDFs', catalogueSource: 'wedding-pdf' },
  { _id: 'sk-native-calendars', name: 'Calendars', catalogueSource: 'calendar' },
  { _id: 'sk-native-digital-invitations', name: 'Digital invitations', catalogueSource: 'invitation' },
];

const sectionCards = [
  { key: 'wedding-pdf-section', source: 'wedding-pdf', title: 'Wedding PDFs', subtitle: 'Personalise and download', href: '/wedding-pdfs' },
  { key: 'calendar-section', source: 'calendar', title: 'Personalised calendars', subtitle: 'Table and wall calendars', href: '/calendar' },
  { key: 'invitation-section', source: 'invitation', title: 'Digital invitations', subtitle: 'Browse templates and create an invitation', href: '/invitations' },
];

function formatCatalogue({ calendars, themes, weddingPdfs = [] }) {
  const cards = [...calendars.map(calendarCard), ...themes.map(invitationCard), ...weddingPdfs.map(weddingPdfCard)];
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
