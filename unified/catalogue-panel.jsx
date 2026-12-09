import { useEffect, useState } from 'react';

const categories = [
  { _id: 'sk-native-wedding-pdfs', name: 'Wedding PDFs', catalogueSource: 'wedding-pdf' },
  { _id: 'sk-native-calendars', name: 'Calendars', catalogueSource: 'calendar' },
  { _id: 'sk-native-digital-invitations', name: 'Digital invitations', catalogueSource: 'invitation' },
];

function formatCatalogue(data = {}, status = 'loading') {
  return { categories, cards: data.galleryCards ?? [], status };
}

export function useSupplementalCatalogue(retry = 0) {
  const [catalogue, setCatalogue] = useState(() => formatCatalogue());
  useEffect(() => {
    const controller = new AbortController();
    setCatalogue(formatCatalogue());
    fetch('/api/sk-unified/catalogue?view=gallery', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (data.version !== 1 || !Array.isArray(data.galleryCards)) throw new Error();
        if (!controller.signal.aborted) setCatalogue(formatCatalogue(data, 'ready'));
      })
      .catch(() => { if (!controller.signal.aborted) setCatalogue(formatCatalogue({}, 'error')); });
    return () => controller.abort();
  }, [retry]);
  return catalogue;
}
