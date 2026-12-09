export function filterSupplementalCards(cards, category, query) {
  if (category && !category.catalogueSource) return [];
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return cards.filter(card => {
    if (category && category.catalogueSource !== card.source) return false;
    const searchable = [card.title, card.subtitle, card.keywords, card.reference].join(' ').toLowerCase();
    return terms.every(term => searchable.includes(term));
  });
}
