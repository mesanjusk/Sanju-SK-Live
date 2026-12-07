const themes = [
  { slug: 'floral', name: 'Floral Wedding', colors: ['#fff8ed', '#742c50', '#c39968'] },
  { slug: 'royal', name: 'Royal Wedding', colors: ['#f3ece3', '#322451', '#956a41'] },
];

function weddingPages(colors) {
  const [backgroundColor, color, accent] = colors;
  const box = (id, label, staticText, y, fontSize, extra = {}) => ({
    id, label, staticText, x: 12, y, width: 76, fontSize,
    color, align: 'center', fontFamily: 'Times-Roman', field: 'STATIC', ...extra,
  });
  const text = (id, label, value, y, size, extra = {}) =>
    box(id, label, value, y, size, { editable: true, required: true, ...extra });
  const couple = (y, size) => text('couple', 'Couple’s names', 'Anaya & Rohan', y, size, { sharedKey: 'couple-names' });
  const page = (id, name, placeholders, options = {}) => ({
    id, name, backgroundColor, size: 'PORTRAIT', ...options,
    placeholders: [
      box('top-ornament', 'Ornament', '*   *   *', 9, 25, { color: accent }),
      ...placeholders,
      box('bottom-ornament', 'Ornament', '*   *   *', 87, 25, { color: accent }),
    ],
  });
  const ceremony = (id, name, time) => page(id, name, [
    couple(24, 22), text('title', 'Function name', name, 36, 40),
    text('date', 'Date', 'Saturday, 12 December', 51, 23),
    text('time', 'Time', time, 57, 22), text('venue', 'Venue', 'Pearl Hall', 65, 24),
  ], { optional: true, repeatable: true });
  return [
    page('cover', 'Cover', [
      box('invitation', 'Heading', 'Together with their families', 25, 25),
      couple(40, 43), text('date', 'Wedding date', 'Saturday, 12 December', 57, 24),
      text('venue', 'Wedding venue', 'Pearl Hall', 65, 23),
    ]),
    ceremony('blessing', 'Blessing Ceremony', '11:00 AM'),
    ceremony('sangeet', 'Sangeet Ceremony', '7:00 PM onwards'),
    page('schedule', 'Wedding Schedule', [
      text('title', 'Page title', 'Wedding Schedule', 25, 35),
      text('events', 'Schedule', '10:00 AM · Wedding Ceremony\n12:30 PM · Lunch', 42, 25),
      text('venue', 'Venue', 'Pearl Hall', 62, 24),
    ], { optional: true, repeatable: true }),
    ceremony('reception', 'Reception', '8:30 PM onwards'),
    page('closing', 'Closing', [
      box('thanks', 'Heading', 'With love and thanks', 29, 34), couple(42, 32),
      text('note', 'Closing message', 'We look forward to celebrating with you.', 58, 24),
    ], { optional: true }),
  ];
}

export async function publishStarterWeddingPdfs(connection) {
  const db = connection.db;
  const migrations = db.collection('__sk_catalogue_migrations');
  const id = 'starter-wedding-pdfs-v1';
  if (await migrations.findOne({ _id: id })) return;
  const session = connection.getClient().startSession();
  try {
    await session.withTransaction(async () => {
      if (await migrations.findOne({ _id: id }, { session })) return;
      const now = new Date();
      for (const item of themes) {
        const slug = 'sk-wedding-pdf-' + item.slug;
        const existing = await db.collection('einvite_themes').findOne({ slug }, { session });
        if (existing) continue;
        const [background, primary, accent] = item.colors;
        const theme = await db.collection('einvite_themes').insertOne({
          slug, name: item.name, type: 'PDF', eventCategory: 'wedding', eventCategories: [],
          description: 'A six-page portrait invitation with editable ceremony details.',
          previewImage: '/wedding-pdfs/covers/' + item.slug + '.svg',
          isPublished: true, isPremium: false, sortOrder: 0, category: 'classic',
          colorPalette: { background, primary, accent, foreground: primary, secondary: background },
          fontPairing: { display: 'Times-Roman', body: 'Helvetica' }, revealMode: 'ANIMATION',
          createdAt: now, updatedAt: now,
        }, { session });
        await db.collection('einvite_templates').insertOne({
          themeId: theme.insertedId, name: item.name, slug: slug + '-classic', sectionOrder: [],
          isPremium: false, pages: weddingPages(item.colors), createdAt: now, updatedAt: now,
        }, { session });
      }
      await migrations.insertOne({ _id: id, completedAt: now }, { session });
    });
  } finally { await session.endSession(); }
}
