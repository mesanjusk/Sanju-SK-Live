import { subscribeNativeGallery } from '@/lib/sk-native-gallery-client.mjs';
import { useEffect, useState } from 'react';

const categories = [
  { _id: 'sk-native-wedding-pdfs', name: 'Wedding PDFs', catalogueSource: 'wedding-pdf' },
  { _id: 'sk-native-calendars', name: 'Calendars', catalogueSource: 'calendar' },
  { _id: 'sk-native-digital-invitations', name: 'Digital invitations', catalogueSource: 'invitation' },
];

function formatCatalogue(data = {}, status = 'loading') {
  return { categories, cards: data.galleryCards ?? [], status };
}

export function useSupplementalCatalogue() {
  const [attempt, setAttempt] = useState(0);
  const [catalogue, setCatalogue] = useState(() => formatCatalogue());
  useEffect(() => {
    const controller = new AbortController();
    setCatalogue(formatCatalogue());
    subscribeNativeGallery(controller.signal)
      .then(data => { if (!controller.signal.aborted) setCatalogue(formatCatalogue(data, 'ready')); })
      .catch(() => { if (!controller.signal.aborted) setCatalogue(formatCatalogue({}, 'error')); });
    return () => controller.abort();
  }, [attempt]);
  return { ...catalogue, retry: () => setAttempt(value => value + 1) };
}
