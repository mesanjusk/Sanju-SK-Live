import test from 'node:test';
import assert from 'node:assert/strict';
import { choiceOf, designAddress, designName, photosOf } from './designModel.mjs';

test('design names: name and code, once each', () => {
  assert.deepEqual([{ name: 'Blue', code: 'VC-1' }, { name: 'VC-1', code: 'VC-1' }, { name: '', code: 'VC-2' }, {}].map(designName), ['Blue (VC-1)', 'VC-1', 'VC-2', 'Design']);
});

test('the old address of an item opens the design that was shared, else its first design', () => {
  const item = { unlisted: true, designs: [{ designUuid: 'a', productUuid: 'pa' }, { designUuid: 'b', productUuid: 'pb' }] };
  assert.deepEqual([designAddress(item), designAddress(item, 'b'), designAddress(item, 'gone')], ['/catalogue/pa', '/catalogue/pb', '/catalogue/pa']);
  assert.equal(designAddress({ ...item, unlisted: undefined }, 'b'), '', 'a design keeps its own page');
  assert.equal(designAddress({ unlisted: true }), '');
});

test('photos and the photo that was looked at', () => {
  const p = { title: 'Card – Blue', images: ['1', '2'], imageAlts: ['front'] };
  assert.deepEqual(photosOf(p), [{ src: '1', alt: 'front' }, { src: '2', alt: 'Card – Blue' }]);
  assert.deepEqual([choiceOf(p, 1), choiceOf({ images: ['1'] }, 0), choiceOf({ images: ['1', '2'], imagePlaceholder: true }, 1)], [{ photo: 1 }, {}, {}]);
  assert.deepEqual(photosOf({ imagePlaceholder: true, images: ['x'] }), []);
});
