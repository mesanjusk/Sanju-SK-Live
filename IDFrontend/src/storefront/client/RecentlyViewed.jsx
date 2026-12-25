'use client';
import { useEffect, useState } from 'react';
import { recent } from './store.js';
import { api } from './http.js';
import CardGrid from './CardGrid';

export default function RecentlyViewed({ except = '', whatsapp }) {
  const ids = recent.use().filter((id) => id !== except).slice(0, 8).join(',');
  const [cards, setCards] = useState([]);
  useEffect(() => {
    if (!ids) return undefined;
    const c = new AbortController();
    api('/api/storefront/cards?ids=' + ids, { signal: c.signal }).then((r) => setCards(r.cards)).catch(() => {});
    return () => c.abort();
  }, [ids]);
  if (cards.length < 2) return null;
  return <section className="st-section" aria-labelledby="st-recent"><h2 id="st-recent">You looked at these</h2><CardGrid cards={cards} whatsapp={whatsapp} plateTitle="" /></section>;
}
