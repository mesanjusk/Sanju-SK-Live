import { readFile } from 'node:fs/promises';

const collections = ['categories', 'subcategories', 'listings'];
const importId = 'print-catalogue-2026-12-04';

export async function importPrintCatalogue(connection, ejson) {
  const db = connection.db;
  const migrations = db.collection('__sk_catalogue_migrations');
  if (await migrations.findOne({ _id: importId })) return;

  const batches = await Promise.all(collections.map(async name => ({
    name,
    rows: ejson.parse(await readFile(new URL('./catalogue-data/' + name + '.json', import.meta.url), 'utf8')),
  })));

  const session = connection.getClient().startSession();
  try {
    await session.withTransaction(async () => {
      if (await migrations.findOne({ _id: importId }, { session })) return;
      for (const { name, rows } of batches) {
        await db.collection(name).bulkWrite(rows.map(({ _id, ...document }) => ({
          updateOne: {
            filter: { _id },
            update: { $setOnInsert: document },
            upsert: true,
          },
        })), { session });
      }
      await migrations.insertOne({ _id: importId, completedAt: new Date() }, { session });
    });
  } finally {
    await session.endSession();
  }
}
