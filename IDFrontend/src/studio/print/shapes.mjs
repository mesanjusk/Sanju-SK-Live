// Shapes for the customer print editor, drawn in a 100 x 100 box and stretched
// to the size of the box. `line: true` shapes are outlines, not filled.
// `h` is the starting height for a starting width of `w` (percent of page width).

const points = (list) => 'M' + list.map(([x, y]) => `${+x.toFixed(1)} ${+y.toFixed(1)}`).join('L') + 'Z';
const around = (n, radius, turn = -90) => points(Array.from({ length: n }, (_, i) => {
  const a = ((turn + (360 / n) * i) * Math.PI) / 180, r = typeof radius === 'function' ? radius(i) : radius;
  return [50 + r * Math.cos(a), 50 + r * Math.sin(a)];
}));
const petals = (n, inner, outer) => Array.from({ length: n }, (_, i) => {
  const at = (deg, r) => { const a = (deg * Math.PI) / 180; return `${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)}`; };
  const mid = (360 / n) * i - 90, half = 180 / n;
  return `M50 50Q${at(mid - half, inner)} ${at(mid, outer)}Q${at(mid + half, inner)} 50 50Z`;
}).join('');
const CIRCLE = 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z';

export const SHAPES = Object.freeze({
  square: { label: 'Square', group: 'Shapes', d: 'M0 0H100V100H0Z' },
  circle: { label: 'Circle', group: 'Shapes', d: CIRCLE },
  triangle: { label: 'Triangle', group: 'Shapes', d: 'M50 0L100 100H0Z' },
  diamond: { label: 'Diamond', group: 'Shapes', d: 'M50 0L100 50L50 100L0 50Z' },
  pentagon: { label: 'Pentagon', group: 'Shapes', d: around(5, 50) },
  hexagon: { label: 'Hexagon', group: 'Shapes', d: around(6, 50) },
  star: { label: 'Star', group: 'Shapes', d: around(10, (i) => (i % 2 ? 20 : 50)) },
  burst: { label: 'Offer burst', group: 'Shapes', d: around(32, (i) => (i % 2 ? 40 : 50)) },
  heart: { label: 'Heart', group: 'Shapes', d: 'M50 96C18 70 0 50 0 28C0 12 12 3 25 3C36 3 45 9 50 19C55 9 64 3 75 3C88 3 100 12 100 28C100 50 82 70 50 96Z' },
  arrow: { label: 'Arrow', group: 'Shapes', w: 30, h: 16, d: 'M0 30H62V0L100 50L62 100V70H0Z' },
  speech: { label: 'Speech bubble', group: 'Shapes', w: 36, h: 26, d: 'M12 0H88A12 14 0 0 1 100 14V62A12 14 0 0 1 88 76H42L22 100V76H12A12 14 0 0 1 0 62V14A12 14 0 0 1 12 0Z' },
  ribbon: { label: 'Ribbon', group: 'Shapes', w: 60, h: 14, d: 'M0 0H100L92 50L100 100H0L8 50Z' },
  line: { label: 'Line', group: 'Lines and frames', w: 50, h: 0.5, d: 'M0 0H100V100H0Z' },
  bar: { label: 'Thick line', group: 'Lines and frames', w: 50, h: 1.6, d: 'M0 0H100V100H0Z' },
  taper: { label: 'Tapered line', group: 'Lines and frames', w: 60, h: 1.6, d: 'M0 50L50 0L100 50L50 100Z' },
  divider: { label: 'Divider', group: 'Lines and frames', w: 60, h: 5, d: 'M0 48L43 44V56L0 52ZM100 48L57 44V56L100 52ZM50 10L55 50L50 90L45 50Z' },
  frame: { label: 'Frame', group: 'Lines and frames', w: 60, h: 40, line: true, d: 'M0 0H100V100H0Z' },
  ring: { label: 'Ring', group: 'Lines and frames', w: 40, h: 40, line: true, d: CIRCLE },
  notched: { label: 'Fancy frame', group: 'Lines and frames', w: 60, h: 40, line: true, d: 'M10 0H90A10 12 0 0 0 100 12V88A10 12 0 0 0 90 100H10A10 12 0 0 0 0 88V12A10 12 0 0 0 10 0Z' },
  corner: { label: 'Corner', group: 'Lines and frames', w: 20, h: 20, line: true, d: 'M0 100V0H100M14 70V14H70' },
  diya: { label: 'Diya', group: 'Festive', d: 'M50 4C62 20 62 34 50 42C38 34 38 20 50 4ZM2 48C30 58 70 58 98 48C94 78 76 96 50 96C24 96 6 78 2 48Z' },
  lotus: { label: 'Lotus', group: 'Festive', w: 30, h: 20, d: 'M50 0C68 26 68 66 50 96C32 66 32 26 50 0ZM22 16C38 34 44 64 46 96C24 86 14 52 22 16ZM78 16C62 34 56 64 54 96C76 86 86 52 78 16ZM0 46C20 50 34 70 42 98C18 98 2 76 0 46ZM100 46C80 50 66 70 58 98C82 98 98 76 100 46Z' },
  flower: { label: 'Flower', group: 'Festive', d: petals(8, 48, 54) },
  marigold: { label: 'Marigold', group: 'Festive', d: petals(16, 44, 56) },
  sparkle: { label: 'Sparkle', group: 'Festive', d: 'M50 0C54 34 66 46 100 50C66 54 54 66 50 100C46 66 34 54 0 50C34 46 46 34 50 0Z' },
  leaf: { label: 'Leaf', group: 'Festive', d: 'M4 96C0 40 34 4 96 4C100 66 62 100 16 90L60 44L10 84Z' },
  drop: { label: 'Paisley drop', group: 'Festive', w: 18, h: 26, d: 'M50 0C62 26 96 44 96 68C96 88 76 100 50 100C24 100 4 88 4 68C4 44 38 26 50 0Z' },
});

export const LINE_WIDTH = 0.6;
export const shapeOf = (name) => SHAPES[name] || SHAPES.square;
export const shapeBox = (name) => {
  const s = shapeOf(name);
  return { t: 'shape', s: name, w: s.w || 26, h: s.h || 26, x: 50, y: 50, rot: 0, color: s.line ? '#b8860b' : '#e60023' };
};
export const shapeGroups = () => {
  const groups = new Map();
  for (const [name, s] of Object.entries(SHAPES)) groups.set(s.group, [...(groups.get(s.group) || []), name]);
  return [...groups];
};
