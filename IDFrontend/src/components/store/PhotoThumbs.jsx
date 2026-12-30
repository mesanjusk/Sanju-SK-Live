import { useEffect, useRef } from 'react';

const small = (url) => url.replace('/image/upload/', '/image/upload/c_fill,w_144,h_144,q_auto,f_auto/');

/** Every photo as a small picture under the big one. photos: [{ src, alt }] */
export default function PhotoThumbs({ photos, at, onPick }) {
  const row = useRef(null);
  // Keep the photo being looked at in view, without moving the page.
  useEffect(() => {
    const el = row.current, thumb = el?.children[at];
    if (thumb) el.scrollTo({ left: thumb.offsetLeft - (el.clientWidth - thumb.offsetWidth) / 2, behavior: 'smooth' });
  }, [at]);
  if (photos.length < 2) return null;
  return (
    <div className="sk-store-thumbs" ref={row} role="group" aria-label="Choose photo">
      {photos.map((p, i) => (
        <button type="button" key={p.src} aria-pressed={i === at} aria-label={`Photo ${i + 1} of ${photos.length}`} onClick={() => onPick(i)}>
          <img src={small(p.src)} alt="" decoding="async" />
        </button>
      ))}
    </div>
  );
}
