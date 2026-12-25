import { useEffect } from 'react';
import { googleFontsHref } from '../fonts.mjs';

export function usePreviewFonts(families) {
  useEffect(() => {
    const href = googleFontsHref(families);
    if (!href || document.querySelector(`link[data-sk-fonts="${href}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = href; link.dataset.skFonts = href;
    document.head.appendChild(link);
  }, [families]);
}
