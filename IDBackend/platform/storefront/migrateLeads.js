// Give leads saved before the pipeline their stage, ID and open-lead key, so
// a returning customer continues the same lead instead of starting another.
// Nothing is deleted or merged. Every change is recorded under a batch and
// can be taken back.
import { randomUUID } from 'node:crypto';
import { normalizeMobile } from '../shopCart.js';
import { isOpenStage, stageOf } from './leads.js';

const LOG = 'lead_migrations';

/** What would change: [{ _id, set }]. Reads only. */
export async function planLeadMigration(db) {
  const leads = await db.collection('leads').find({}, { projection: { phone: 1, status: 1, stage: 1, leadUuid: 1, openKey: 1, updatedAt: 1, createdAt: 1 } }).toArray();
  const taken = new Set(leads.map((l) => l.openKey).filter(Boolean)), changes = [];
  const recent = (l) => new Date(l.updatedAt || l.createdAt || 0).getTime();
  // Newest first, so with several open leads for one number the latest keeps the key.
  for (const l of leads.sort((a, b) => recent(b) - recent(a))) {
    const set = {}, stage = stageOf(l), mobile = normalizeMobile(l.phone);
    if (!l.leadUuid) set.leadUuid = randomUUID();
    if (!l.stage) set.stage = stage;
    if (!l.openKey && mobile && isOpenStage(stage) && !taken.has(mobile)) { set.openKey = mobile; taken.add(mobile); }
    if (Object.keys(set).length) changes.push({ _id: l._id, set });
  }
  return { total: leads.length, changes, withoutMobile: leads.filter((l) => !normalizeMobile(l.phone)).length };
}

export async function applyLeadMigration(db, { batch = randomUUID(), now = new Date() } = {}) {
  const plan = await planLeadMigration(db);
  let changed = 0;
  for (let i = 0; i < plan.changes.length; i += 500) {
    const part = plan.changes.slice(i, i + 500);
    await db.collection(LOG).insertMany(part.map((c) => ({ batch, leadId: c._id, set: c.set, at: now })));
    // Each field is only written where it is still missing.
    const out = await db.collection('leads').bulkWrite(part.map((c) => ({ updateOne: { filter: { _id: c._id, ...Object.fromEntries(Object.keys(c.set).map((k) => [k, { $in: [null, ''] }])) }, update: { $set: c.set } } })), { ordered: false });
    changed += out.modifiedCount;
  }
  return { batch, planned: plan.changes.length, changed };
}

/** Remove only what the batch wrote, and only where it is still the same value. */
export async function rollbackLeadMigration(db, batch) {
  const rows = await db.collection(LOG).find({ batch }).toArray();
  let restored = 0;
  for (const row of rows) for (const [key, value] of Object.entries(row.set)) {
    const out = await db.collection('leads').updateOne({ _id: row.leadId, [key]: value }, { $unset: { [key]: '' } });
    restored += out.modifiedCount;
  }
  return { leads: rows.length, fields: restored };
}
