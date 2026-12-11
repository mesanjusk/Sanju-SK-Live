// One-time, repeat-safe copy of the website's own database into web_*
// collections inside the MIS database.
//
// - Reads every website collection and inserts missing documents into
//   web_<name> with the SAME _id. Documents already there are left alone, so
//   running it again copies nothing twice.
// - Only ever writes to collections whose name starts with web_. It never
//   updates, deletes or drops anything, and never touches MIS collections.
// - Dry run unless apply is true.

const PREFIX = 'web_';
const BATCH = 500;

export function targetName(name) {
  const value = String(name);
  const target = value.startsWith(PREFIX) ? value : PREFIX + value;
  if (!target.startsWith(PREFIX)) throw Error('Refusing non-web_ target ' + target);
  return target;
}

async function missingIds(sourceCol, targetCol, ids) {
  const found = await targetCol.find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray();
  const have = new Set(found.map((d) => String(d._id)));
  return ids.filter((id) => !have.has(String(id)));
}

export async function copyWebsiteIntoMis({ source, target, apply = false, log = () => {} }) {
  if (source.databaseName === target.databaseName) throw Error('Source and target must be different databases');
  const collections = (await source.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name).filter((n) => !n.startsWith('system.')).sort();
  const report = [];
  for (const name of collections) {
    const to = targetName(name);
    const sourceCol = source.collection(name);
    const targetCol = target.collection(to);
    const sourceCount = await sourceCol.countDocuments({});
    const targetBefore = await targetCol.countDocuments({});
    let toCopy = 0;
    let inserted = 0;
    const cursor = sourceCol.find({}, { projection: { _id: 1 } }).batchSize(BATCH);
    let ids = [];
    const flush = async () => {
      if (!ids.length) return;
      const missing = await missingIds(sourceCol, targetCol, ids);
      toCopy += missing.length;
      if (apply && missing.length) {
        const docs = await sourceCol.find({ _id: { $in: missing } }).toArray();
        try {
          const res = await targetCol.insertMany(docs, { ordered: false });
          inserted += res.insertedCount;
        } catch (error) {
          // Another run inserted some first: duplicates are fine, anything else is not.
          if (error?.code !== 11000 && !(error?.writeErrors || []).every((e) => e.code === 11000)) throw error;
          inserted += error?.result?.insertedCount ?? error?.insertedCount ?? 0;
        }
      }
      ids = [];
    };
    for await (const doc of cursor) { ids.push(doc._id); if (ids.length >= BATCH) await flush(); }
    await flush();
    const targetAfter = apply ? await targetCol.countDocuments({}) : targetBefore;
    const row = { source: name, target: to, sourceCount, targetBefore, toCopy, inserted, targetAfter };
    log(row);
    report.push(row);
  }
  return { apply, sourceDatabase: source.databaseName, targetDatabase: target.databaseName, collections: report };
}
