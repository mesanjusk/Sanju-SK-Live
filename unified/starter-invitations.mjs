import { THEMES, seedThumbnailFor } from './starter-theme-data.mjs';

export async function publishStarterInvitations(db) {
  const migrations = db.collection('__sk_catalogue_migrations');
  const migration = 'starter-invitations-v1';
  const themes = db.collection('einvite_themes');
  // Record whether this was a new catalogue before writing any starters.
  const existing = await migrations.findOne({ _id: migration });
  if (existing?.completed) return;
  const state = await migrations.findOneAndUpdate(
    { _id: migration },
    { $setOnInsert: { empty: !await themes.findOne({}, { projection: { _id: 1 } }) } },
    { upsert: true, returnDocument: 'after', includeResultMetadata: false },
  );
  if (state.empty) {
    const starterSlugs = ['royal', 'traditional', 'minimal'];
    const now = new Date();
    await themes.bulkWrite(THEMES.filter(theme => starterSlugs.includes(theme.slug)).map(theme => ({
      updateOne: {
        filter: { slug: theme.slug },
        update: { $setOnInsert: {
          ...theme,
          type: 'WEBSITE',
          isPublished: true,
          eventCategories: [],
          revealMode: 'ANIMATION',
          previewImage: seedThumbnailFor(theme.slug),
          createdAt: now,
          updatedAt: now,
        } },
        upsert: true,
      },
    })));
  }
  await migrations.updateOne({ _id: migration }, { $set: { completed: true } });
}
