// Minimal in-memory stand-in for the MongoDB driver methods the platform uses.
// It enforces unique indexes so conflict handling is exercised for real.

function get(doc, path) {
  return path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc);
}

function matches(doc, filter) {
  return Object.entries(filter).every(([key, cond]) => {
    if (key === '$or') return cond.some(sub => matches(doc, sub));
    const value = get(doc, key);
    if (cond && typeof cond === 'object' && !Array.isArray(cond) && Object.keys(cond).some(k => k.startsWith('$'))) {
      if ('$exists' in cond) return (value !== undefined) === cond.$exists;
      if ('$in' in cond) return cond.$in.includes(value);
      if ('$lt' in cond) return value < cond.$lt;
      throw new Error('Unsupported operator in fake: ' + Object.keys(cond));
    }
    if (Array.isArray(value)) return value.includes(cond);
    return value === cond;
  });
}

function project(doc, projection) {
  if (!projection) return structuredClone(doc);
  const out = structuredClone(doc);
  const excludes = Object.entries(projection).filter(([, v]) => v === 0).map(([k]) => k);
  if (excludes.length) { excludes.forEach(k => delete out[k]); return out; }
  return Object.fromEntries(Object.entries(out).filter(([k]) => projection[k]));
}

class Cursor {
  constructor(rows) { this.rows = rows; }
  sort(spec) {
    const [[key, dir]] = Object.entries(spec);
    this.rows.sort((a, b) => (get(a, key) > get(b, key) ? dir : -dir));
    return this;
  }
  limit(n) { this.rows = this.rows.slice(0, n); return this; }
  async toArray() { return this.rows; }
}

class Collection {
  constructor() { this.docs = []; this.uniques = []; }
  async createIndex(key, options = {}) {
    if (options.unique) this.uniques.push(Object.keys(key));
    return Object.keys(key).join('_');
  }
  checkUnique(doc, ignore) {
    for (const fields of this.uniques) {
      if (fields.some(f => get(doc, f) === undefined)) continue;
      const clash = this.docs.find(d => d !== ignore && fields.every(f => get(d, f) === get(doc, f)));
      if (clash) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
    }
  }
  async insertOne(doc) {
    this.checkUnique(doc);
    this.docs.push(structuredClone(doc));
    return { acknowledged: true };
  }
  async findOne(filter, options = {}) {
    let rows = this.docs.filter(d => matches(d, filter));
    if (options.sort) rows = new Cursor(rows).sort(options.sort).rows;
    return rows[0] ? project(rows[0], options.projection) : null;
  }
  find(filter, options = {}) {
    return new Cursor(this.docs.filter(d => matches(d, filter)).map(d => project(d, options.projection)));
  }
  async updateOne(filter, update, options = {}) {
    const doc = this.docs.find(d => matches(d, filter));
    if (!doc) {
      if (!options.upsert) return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
      const plain = Object.fromEntries(Object.entries(filter).filter(([, v]) => v === null || typeof v !== 'object'));
      await this.insertOne({ ...plain, ...(update.$setOnInsert ?? {}), ...(update.$set ?? {}) });
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
    }
    const next = structuredClone(doc);
    for (const [k, v] of Object.entries(update.$set ?? {})) next[k] = v;
    for (const k of Object.keys(update.$unset ?? {})) delete next[k];
    for (const [k, v] of Object.entries(update.$inc ?? {})) next[k] = (next[k] ?? 0) + v;
    this.checkUnique(next, doc);
    Object.keys(doc).forEach(k => delete doc[k]);
    Object.assign(doc, next);
    return { matchedCount: 1, modifiedCount: 1 };
  }
  async deleteOne(filter) {
    const i = this.docs.findIndex(d => matches(d, filter));
    if (i < 0) return { deletedCount: 0 };
    this.docs.splice(i, 1);
    return { deletedCount: 1 };
  }
  async countDocuments(filter = {}) { return this.docs.filter(d => matches(d, filter)).length; }
  async estimatedDocumentCount() { return this.docs.length; }
}

export function fakeDb(name = 'sanjusk_fresh') {
  const collections = new Map();
  const db = {
    databaseName: name,
    collection(n) {
      if (!collections.has(n)) collections.set(n, new Collection());
      return collections.get(n);
    },
    listCollections() { return { toArray: async () => [...collections.keys()].map(n => ({ name: n })) }; },
    async createCollection(n) { db.collection(n); },
    collections,
  };
  return db;
}

/** Ensure the unique indexes the platform relies on (as the initializer does). */
export async function withPlatformIndexes(db) {
  const { ensurePlatformDatabase } = await import('../../platform/collections.js');
  await ensurePlatformDatabase(db, { expectedName: db.databaseName });
  return db;
}
