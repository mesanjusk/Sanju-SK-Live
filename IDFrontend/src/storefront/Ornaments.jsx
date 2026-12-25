// Drawings made for this site: a toran (the marigold and mango-leaf garland
// hung over the door at an Indian wedding) and a mandap arch for the card.

/** Repeats across any width. Decorative. */
export function Toran() {
  return (
    <svg className="st-toran" aria-hidden="true" focusable="false" width="100%" height="64">
      <defs>
        <g id="st-marigold">
          <circle r="6.200" fill="#d98a1f" /><circle r="4.200" fill="#eba63a" /><circle r="1.900" fill="#c4720f" />
        </g>
        <path id="st-leaf" d="M0 0c4.800 6 5.200 17 0 27C-5.200 17-4.800 6 0 0Z" />
        <pattern id="st-garland" width="96" height="64" patternUnits="userSpaceOnUse">
          <path d="M0 6Q48 26 96 6" fill="none" stroke="#c9a86a" strokeWidth="1.600" />
          <g fill="#4d7a4f"><use href="#st-leaf" x="24" y="13" /><use href="#st-leaf" x="72" y="13" /></g>
          <g fill="#3c6643"><use href="#st-leaf" x="48" y="16" /></g>
          <use href="#st-marigold" x="0" y="8" /><use href="#st-marigold" x="96" y="8" /><use href="#st-marigold" x="0" y="20" /><use href="#st-marigold" x="96" y="20" /><use href="#st-marigold" x="0" y="32" /><use href="#st-marigold" x="96" y="32" />
          <use href="#st-marigold" x="24" y="13" /><use href="#st-marigold" x="48" y="16" /><use href="#st-marigold" x="72" y="13" />
        </pattern>
      </defs>
      <rect width="100%" height="64" fill="url(#st-garland)" />
    </svg>
  );
}

/** The border of the sample invitation: an arch with a lotus and corner sprigs. */
export function ArchBorder() {
  const arch = 'M22 398V132c0-20 16-26 26-38 12-15 20-34 44-42 24-8 40-18 58-34 18 16 34 26 58 34 24 8 32 27 44 42 10 12 26 18 26 38v266Z';
  return (
    <svg className="st-invite-border" viewBox="0 0 300 420" aria-hidden="true" focusable="false" preserveAspectRatio="none">
      <path d={arch} fill="none" stroke="#a97b2f" strokeWidth="2.200" vectorEffect="non-scaling-stroke" />
      <path d={arch} fill="none" stroke="#a97b2f" strokeWidth=".9" transform="translate(12 16.500) scale(.92 .925)" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
export function Lotus() {
  return (
    <svg className="st-lotus" viewBox="0 0 80 40" aria-hidden="true" focusable="false" fill="none" stroke="#a97b2f" strokeWidth="1.500" strokeLinejoin="round">
      <path d="M40 4c7 7 9 17 0 29-9-12-7-22 0-29Z" fill="#f3dfc0" /><path d="M36 14c-9-2-14 1-17 5 3 9 11 14 21 14M44 14c9-2 14 1 17 5-3 9-11 14-21 14" /><path d="M20 21C12 21 7 24 4 28c8 7 22 8 36 5M60 21c8 0 13 3 16 7-8 7-22 8-36 5" />
    </svg>
  );
}
