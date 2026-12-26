export type ThemeColorPalette = {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  foreground: string;
};

export type ThemeFontPairing = {
  display: string;
  body: string;
  script: string;
};

const FONT_VAR_MAP: Record<string, string> = {
  "Playfair Display": "var(--font-playfair)",
  "Great Vibes": "var(--font-great-vibes)",
  Inter: "var(--font-inter)",
  "Cormorant Garamond": "var(--font-cormorant)",
  "EB Garamond": "var(--font-eb-garamond)",
};

export function fontVarFor(fontName: string) {
  return FONT_VAR_MAP[fontName] ?? "var(--font-inter)";
}

function luminance(hex: string) {
  const value = /^#([0-9a-f]{6})/i.exec(hex)?.[1];
  if (!value) return null;
  const [r, g, b] = [0, 2, 4].map((at) => {
    const channel = parseInt(value.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The first of these colours that is easy to read on the background, else the clearest one. */
export function readableOn(background: string, inks: string[]) {
  const back = luminance(background);
  if (back == null) return inks[0];
  const rated = inks.map((ink) => {
    const light = luminance(ink) ?? back;
    return { ink, contrast: (Math.max(light, back) + 0.05) / (Math.min(light, back) + 0.05) };
  });
  return (rated.find((item) => item.contrast >= 4.5) ?? rated.sort((a, b) => b.contrast - a.contrast)[0]).ink;
}

export function buildInviteThemeStyle(
  palette: ThemeColorPalette,
  fonts: ThemeFontPairing,
): React.CSSProperties {
  return {
    "--inv-primary": palette.primary,
    "--inv-secondary": palette.secondary,
    "--inv-accent": palette.accent,
    "--inv-background": palette.background,
    "--inv-foreground": palette.foreground,
    // Text on an accent-coloured button, and on the cream seal of the opening page.
    "--inv-on-accent": readableOn(palette.accent, [palette.primary, "#ffffff", "#241a12"]),
    "--inv-on-seal": readableOn("#eaddc0", [palette.primary, palette.foreground, "#4a2f12"]),
    "--inv-font-display": fontVarFor(fonts.display),
    "--inv-font-body": fontVarFor(fonts.body),
    "--inv-font-script": fontVarFor(fonts.script),
    background: palette.background,
    color: palette.foreground,
  } as React.CSSProperties;
}
