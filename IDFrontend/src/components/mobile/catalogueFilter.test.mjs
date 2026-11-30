import test from 'node:test';
import assert from 'node:assert/strict';
import { filterSupplementalCards } from './catalogueFilter.mjs';

const cards = [
  { source: 'calendar', title: 'Wall calendar', subtitle: '3-page front & back' },
  { source: 'calendar', title: 'Table calendar', subtitle: '6-page front & back' },
  { source: 'invitation', title: 'Royal', subtitle: 'Digital invitation · wedding' },
];

test('supplemental products use the shared category and product search inputs', () => {
  assert.deepEqual(filterSupplementalCards(cards, { catalogueSource: 'calendar' }, ''), cards.slice(0, 2));
  assert.deepEqual(filterSupplementalCards(cards, { _id: 'print-category' }, ''), []);
  assert.deepEqual(filterSupplementalCards(cards, null, 'wedding royal'), [cards[2]]);
  assert.deepEqual(filterSupplementalCards(cards, null, '  WALL calendar  '), [cards[0]]);
});
