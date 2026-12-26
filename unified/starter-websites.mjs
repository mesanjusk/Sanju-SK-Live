// The first wedding website designs, wording and section artwork, so the shop and
// Admin → E-Invite are not empty. Runs once per database: whatever staff change
// or delete afterwards stays that way. The artwork is our own (public/invite-designs).

const art = (slug, page) => `/invite-designs/${slug}-${page}.webp`;
const sections = ['ENVELOPE', 'HERO', 'COUNTDOWN', 'HALDI', 'SANGEET', 'WEDDING', 'RECEPTION', 'GALLERY', 'VENUE', 'RSVP', 'THANK_YOU'];
// a: opening page with the main artwork, b: framed page, c: quiet page.
const pageFor = { ENVELOPE: 'a', HERO: 'a', COUNTDOWN: 'c', HALDI: 'b', MEHENDI: 'b', SANGEET: 'b', WEDDING: 'b', PHERAS: 'b', RECEPTION: 'b', GALLERY: 'c', VENUE: 'b', RSVP: 'c', THANK_YOU: 'a' };
const classic = { display: 'Playfair Display', body: 'Cormorant Garamond', script: 'Great Vibes' };
const garamond = { display: 'Playfair Display', body: 'EB Garamond', script: 'Great Vibes' };

const DESIGNS = [
  { slug: 'rajwada', name: 'Rajwada', category: 'traditional', description: 'A palace arch in deep maroon and gold, with hanging lamps and lotus flowers.',
    palette: ['#7a1626', '#f3dfc0', '#a8741f', '#fffaf0', '#4a1118'], fonts: classic, opening: 'PETALS', eyebrow: '॥ श्री गणेशाय नमः ॥',
    letter: 'With the blessings of our elders, we request the honour of your presence at our wedding.', thanks: 'Your blessings are the most precious gift.' },
  { slug: 'paithani', name: 'Paithani', category: 'traditional', description: 'A Paithani saree border with lotus motifs and peacock feathers in green, purple and gold.',
    palette: ['#5d1f55', '#efe3c4', '#1c5a4c', '#fffdf6', '#33142f'], fonts: classic, opening: 'MAGIC_BLOOM', eyebrow: '॥ श्री गणेश प्रसन्न ॥',
    letter: 'आमच्या कुटुंबातील या मंगल सोहळ्यास आपण सहकुटुंब उपस्थित राहून वधू-वरांस शुभाशीर्वाद द्यावेत, ही नम्र विनंती.', thanks: 'आपली उपस्थिती हाच आमचा आनंद. आपले मनःपूर्वक स्वागत!' },
  { slug: 'genda', name: 'Genda Phool', category: 'traditional', description: 'Marigold garlands and mango leaves for a bright, traditional welcome.',
    palette: ['#a24a08', '#ffe9a6', '#c8821b', '#fffaf0', '#5a2c08'], fonts: classic, opening: 'PETALS', eyebrow: 'शुभ विवाह',
    letter: 'Come share the colour, the music and the joy as two families become one.', thanks: 'Thank you for being part of our celebration.' },
  { slug: 'kamal', name: 'Kamal', category: 'fusion', description: 'Pink lotus flowers on a still pond, soft and calm.',
    palette: ['#a5405c', '#f8dfe0', '#b98847', '#fff8f2', '#5c2536'], fonts: classic, opening: 'MAGIC_BLOOM', eyebrow: 'Together with our families',
    letter: 'We invite you to celebrate the day we begin our life together.', thanks: 'With love and gratitude, we can’t wait to see you.' },
  { slug: 'bodhi', name: 'Bodhi', category: 'traditional', description: 'Bodhi leaves, white lotus and the Dhamma wheel in soft blue and gold.',
    palette: ['#1f4b7d', '#dfeaf6', '#9a7228', '#fbfaf4', '#1d3350'], fonts: garamond, opening: 'SPARKLES', eyebrow: 'नमो बुद्धाय',
    letter: 'आमच्या मंगल परिणय सोहळ्यास आपण सहपरिवार उपस्थित राहून नवदाम्पत्यास मंगल शुभेच्छा द्याव्यात, ही विनंती.', thanks: 'भवतु सब्ब मंगलं. आपले मनःपूर्वक स्वागत!' },
  { slug: 'vanashri', name: 'Vanashri', category: 'modern', description: 'Fresh green leaves and cream flowers around a fine gold frame.',
    palette: ['#3d5a3a', '#dfe8cf', '#a9853f', '#fbfaf3', '#2c3f2a'], fonts: garamond, opening: 'SPARKLES', eyebrow: 'We are getting married',
    letter: 'Two hearts, two families, one beautiful beginning. Please join us.', thanks: 'Thank you for your love and your blessings.' },
  { slug: 'chandni', name: 'Chandni Raat', category: 'modern', description: 'A moonlit palace with lanterns and stars in midnight blue and gold.',
    palette: ['#f3d48a', '#28336f', '#e2bd6c', '#141f4a', '#f4efe0'], fonts: classic, opening: 'SPARKLES', eyebrow: 'An evening to remember',
    letter: 'Under the stars, with everyone we love, we say yes. Please be there with us.', thanks: 'The night will shine brighter with you there.' },
];

const TEXTS = [
  ['Ganesh invocation', 'Hindu', 'HERO', 'blessing', '॥ श्री गणेशाय नमः ॥'],
  ['Shubh Vivah', 'General', 'HERO', 'heading', 'शुभ विवाह'],
  ['Namo Buddhay', 'General', 'HERO', 'blessing', 'नमो बुद्धाय'],
  ['Marathi invitation', 'Marathi', 'HERO', 'body', 'आमच्या कुटुंबातील या मंगल सोहळ्यास आपण सहकुटुंब उपस्थित राहून वधू-वरांस शुभाशीर्वाद द्यावेत, ही नम्र विनंती.'],
  ['Hindi invitation', 'Hindu', 'HERO', 'body', 'हमारे परिवार के इस मंगल अवसर पर आप सपरिवार पधारकर वर-वधू को अपना आशीर्वाद दें, यही हमारा स्नेहपूर्ण आग्रह है।'],
  ['English invitation', 'General', 'HERO', 'body', 'With the blessings of our elders, we request the honour of your presence at our wedding.'],
  ['Haldi line', 'General', 'HALDI', 'body', 'A morning of yellow, laughter and blessings.'],
  ['Sangeet line', 'General', 'SANGEET', 'body', 'Bring your dancing shoes. The night is ours!'],
  ['Marathi thank you', 'Marathi', 'THANK_YOU', 'body', 'आपली उपस्थिती हाच आमचा आनंद. आपले मनःपूर्वक स्वागत!'],
  ['Hindi thank you', 'Hindu', 'THANK_YOU', 'body', 'आपकी उपस्थिति ही हमारा सबसे बड़ा उपहार है।'],
];

const themeOf = (d, sortOrder, now) => {
  const [primary, secondary, accent, background, foreground] = d.palette;
  return {
    type: 'WEBSITE', name: d.name, slug: d.slug, description: d.description, previewImage: `/invite-designs/${d.slug}-shop.webp`,
    category: d.category, eventCategory: 'wedding', eventCategories: ['wedding'], colorPalette: { primary, secondary, accent, background, foreground }, fontPairing: d.fonts,
    content: { eyebrow: d.eyebrow, invitationLetter: d.letter, thankYou: d.thanks, storyHeadline: 'Our moments' },
    decorAssets: {
      eventSections: ['Haldi', 'Sangeet', 'Wedding', 'Reception'], revealTransition: 'FADE', revealAnimation: { preset: d.opening, intensity: 1, speed: 1 },
      // This page is drawn on a dark colour by default; ours is light artwork (or night sky).
      elementStyles: Object.fromEntries([['heading', primary], ['names', accent], ['message', foreground]].map(([part, color]) => ['THANK_YOU.' + part, { color, hidden: false, x: 0, y: 0, showBackground: false }])),
      sectionImages: Object.fromEntries(Object.entries(pageFor).map(([section, page]) => [section, art(d.slug, page)])),
    },
    isPremium: false, isPublished: true, sortOrder, revealMode: 'ANIMATION', revealVideoUrl: null, createdAt: now, updatedAt: now,
  };
};

export async function publishStarterWebsites(db, now = new Date()) {
  const migrations = db.collection('__sk_catalogue_migrations'), id = 'starter-websites-v1';
  if ((await migrations.findOne({ _id: id }))?.completedAt) return { skipped: true };
  const themes = db.collection('einvite_themes'), templates = db.collection('einvite_templates'), dates = { createdAt: now, updatedAt: now };
  for (const [i, d] of DESIGNS.entries()) {
    // Insert only, so a design that already uses this name is never changed.
    await themes.updateOne({ slug: d.slug }, { $setOnInsert: themeOf(d, i, now) }, { upsert: true });
    const theme = await themes.findOne({ slug: d.slug }, { projection: { _id: 1 } });
    await templates.updateOne({ slug: d.slug + '-classic' }, { $setOnInsert: { name: d.name + ' Classic', slug: d.slug + '-classic', themeId: theme._id, sectionOrder: sections, isPremium: false, ...dates } }, { upsert: true });
    for (const [n, page] of ['a', 'b', 'c'].entries()) {
      const url = art(d.slug, page);
      await db.collection('einvite_theme_library_assets').updateOne({ url }, { $setOnInsert: { name: `${d.name} ${['opening', 'frame', 'quiet'][n]} page`, kind: 'IMAGE', url, thumbnailUrl: null, category: d.name, community: null, sortOrder: i * 3 + n, ...dates } }, { upsert: true });
    }
  }
  for (const [i, [title, community, section, role, text]] of TEXTS.entries()) {
    await db.collection('einvite_theme_content_items').updateOne({ title }, { $setOnInsert: { title, community, section, role, text, previewImage: null, sortOrder: i, ...dates } }, { upsert: true });
  }
  await migrations.updateOne({ _id: id }, { $set: { completedAt: now } }, { upsert: true });
  return { designs: DESIGNS.length, texts: TEXTS.length };
}
