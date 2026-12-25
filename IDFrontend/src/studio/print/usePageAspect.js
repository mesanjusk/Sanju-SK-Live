import { useEffect, useState } from 'react';
import { sizeOf } from './printFields.mjs';

/** Width / height of a design: the first product photo's shape, or the ordered size when there is no photo. */
export function usePageAspect(images, options) {
  const [photoAspect, setPhotoAspect] = useState(0);
  const first = images[0];
  useEffect(() => {
    if (!first) return undefined;
    const img = new Image();
    img.onload = () => { if (img.naturalWidth && img.naturalHeight) setPhotoAspect(img.naturalWidth / img.naturalHeight); };
    img.src = first;
    return () => { img.onload = null; };
  }, [first]);
  return Math.min(3, Math.max(0.33, first ? photoAspect || 3 / 4 : sizeOf(options)));
}
