const { MongoClient, ObjectId } = require('mongodb');
const crypto = require('crypto');

let client = null;
let db = null;
let isInMemory = false;

function clone(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof ObjectId) return new ObjectId(value.toString());
  if (Array.isArray(value)) return value.map(clone);
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = clone(v);
    }
    return out;
  }
  return value;
}

function valuesEqual(a, b) {
  if (a === b) return true;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof ObjectId && b instanceof ObjectId) return a.toString() === b.toString();
  if (a instanceof ObjectId && typeof b === 'string') return a.toString() === b;
  if (typeof a === 'string' && b instanceof ObjectId) return a === b.toString();
  return false;
}

function getNestedValue(doc, path) {
  const parts = path.split('.');
  let current = doc;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    current = current[part];
  }
  return current;
}

function matchesCondition(docValue, condition) {
  if (condition && typeof condition === 'object' && !(condition instanceof Date) && !(condition instanceof ObjectId) && !Array.isArray(condition)) {
    const ops = Object.keys(condition);
    if (ops.some((k) => k.startsWith('$'))) {
      for (const [op, target] of Object.entries(condition)) {
        const cmpVal = docValue instanceof Date ? docValue.getTime() : docValue;
        const tgtVal = target instanceof Date ? target.getTime() : target;

        if (op === '$lte' && !(cmpVal !== undefined && cmpVal !== null && cmpVal <= tgtVal)) return false;
        if (op === '$lt' && !(cmpVal !== undefined && cmpVal !== null && cmpVal < tgtVal)) return false;
        if (op === '$gte' && !(cmpVal !== undefined && cmpVal !== null && cmpVal >= tgtVal)) return false;
        if (op === '$gt' && !(cmpVal !== undefined && cmpVal !== null && cmpVal > tgtVal)) return false;
        if (op === '$ne' && valuesEqual(docValue, target)) return false;
        if (op === '$in' && !(Array.isArray(target) && target.some((item) => valuesEqual(docValue, item)))) return false;
        if (op === '$exists') {
          const exists = docValue !== undefined;
          if (Boolean(target) !== exists) return false;
        }
      }
      return true;
    }
  }
  return valuesEqual(docValue, condition);
}

function matchesFilter(doc, filter = {}) {
  for (const [key, condition] of Object.entries(filter)) {
    if (key === '$or' && Array.isArray(condition)) {
      if (!condition.some((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    if (key === '$and' && Array.isArray(condition)) {
      if (!condition.every((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    const docValue = getNestedValue(doc, key);
    if (!matchesCondition(docValue, condition)) return false;
  }
  return true;
}

function applyUpdate(doc, update) {
  const next = clone(doc);
  if (update.$set) {
    for (const [k, v] of Object.entries(update.$set)) {
      next[k] = clone(v);
    }
  }
  if (update.$unset) {
    for (const k of Object.keys(update.$unset)) {
      delete next[k];
    }
  }
  if (update.$inc) {
    for (const [k, v] of Object.entries(update.$inc)) {
      next[k] = (Number(next[k]) || 0) + Number(v);
    }
  }
  return next;
}

class InMemoryCursor {
  constructor(docs) {
    this._docs = docs;
    this._sort = null;
    this._limit = null;
  }

  sort(sortSpec) {
    this._sort = sortSpec;
    return this;
  }

  limit(n) {
    this._limit = n;
    return this;
  }

  async toArray() {
    let result = [...this._docs];
    if (this._sort) {
      const entries = Object.entries(this._sort);
      result.sort((a, b) => {
        for (const [field, dir] of entries) {
          const va = a[field] instanceof Date ? a[field].getTime() : a[field];
          const vb = b[field] instanceof Date ? b[field].getTime() : b[field];
          if (va === vb) continue;
          if (va === undefined || va === null) return dir;
          if (vb === undefined || vb === null) return -dir;
          return va < vb ? -dir : dir;
        }
        return 0;
      });
    }
    if (typeof this._limit === 'number' && this._limit >= 0) {
      result = result.slice(0, this._limit);
    }
    return result.map(clone);
  }
}

class InMemoryCollection {
  constructor(name) {
    this.name = name;
    this.docs = [];
    this.uniqueFields = [];
  }

  async createIndex(fields, options = {}) {
    if (options.unique) {
      this.uniqueFields.push(Object.keys(fields));
    }
    return `${this.name}_idx`;
  }

  _checkUnique(candidate, ignoreId = null) {
    for (const keySet of this.uniqueFields) {
      const duplicate = this.docs.find((existing) => {
        if (ignoreId && valuesEqual(existing._id, ignoreId)) return false;
        return keySet.every((k) => valuesEqual(existing[k], candidate[k]));
      });
      if (duplicate) {
        const err = new Error(`E11000 duplicate key error collection: ${this.name}`);
        err.code = 11000;
        throw err;
      }
    }
  }

  find(filter = {}) {
    const matched = this.docs.filter((doc) => matchesFilter(doc, filter));
    return new InMemoryCursor(matched);
  }

  async findOne(filter = {}) {
    const found = this.docs.find((doc) => matchesFilter(doc, filter));
    return found ? clone(found) : null;
  }

  async insertOne(doc) {
    const newDoc = clone(doc);
    if (!newDoc._id) {
      newDoc._id = crypto.randomBytes(12).toString('hex');
    }
    this._checkUnique(newDoc);
    this.docs.push(newDoc);
    return { insertedId: newDoc._id, acknowledged: true };
  }

  async updateOne(filter, update) {
    const index = this.docs.findIndex((doc) => matchesFilter(doc, filter));
    if (index === -1) {
      return { matchedCount: 0, modifiedCount: 0, acknowledged: true };
    }
    const updated = applyUpdate(this.docs[index], update);
    this._checkUnique(updated, this.docs[index]._id);
    this.docs[index] = updated;
    return { matchedCount: 1, modifiedCount: 1, acknowledged: true };
  }

  async findOneAndUpdate(filter, update, options = {}) {
    const candidates = this.docs
      .map((doc, idx) => ({ doc, idx }))
      .filter(({ doc }) => matchesFilter(doc, filter));

    if (candidates.length === 0) return null;

    if (options.sort) {
      const entries = Object.entries(options.sort);
      candidates.sort((a, b) => {
        for (const [field, dir] of entries) {
          const va = a.doc[field] instanceof Date ? a.doc[field].getTime() : a.doc[field];
          const vb = b.doc[field] instanceof Date ? b.doc[field].getTime() : b.doc[field];
          if (va === vb) continue;
          return va < vb ? -dir : dir;
        }
        return 0;
      });
    }

    const target = candidates[0];
    const previous = clone(target.doc);
    const updated = applyUpdate(target.doc, update);
    this._checkUnique(updated, target.doc._id);
    this.docs[target.idx] = updated;

    return options.returnDocument === 'after' ? clone(updated) : previous;
  }

  async deleteOne(filter) {
    const index = this.docs.findIndex((doc) => matchesFilter(doc, filter));
    if (index === -1) return { deletedCount: 0, acknowledged: true };
    this.docs.splice(index, 1);
    return { deletedCount: 1, acknowledged: true };
  }

  async deleteMany(filter = {}) {
    const before = this.docs.length;
    this.docs = this.docs.filter((doc) => !matchesFilter(doc, filter));
    return { deletedCount: before - this.docs.length, acknowledged: true };
  }

  async countDocuments(filter = {}) {
    return this.docs.filter((doc) => matchesFilter(doc, filter)).length;
  }
}

class InMemoryDatabase {
  constructor() {
    this.collections = new Map();
  }

  collection(name) {
    if (!this.collections.has(name)) {
      this.collections.set(name, new InMemoryCollection(name));
    }
    return this.collections.get(name);
  }
}

async function ensureIndexes(database) {
  await database.collection('Users').createIndex({ email: 1 }, { unique: true });
  await database.collection('Alarms').createIndex({ userId: 1 });
  await database.collection('ScheduledMessages').createIndex({ status: 1, scheduledAt: 1 });
  await database.collection('ScheduledMessages').createIndex({ userId: 1, createdAt: -1 });
  await database.collection('ScheduledMessages').createIndex({ metaMessageId: 1 });
  await database.collection('MessageHistory').createIndex({ userId: 1, sentAt: -1 });
  await database.collection('OptOuts').createIndex({ phone: 1 }, { unique: true });
}

async function connectDatabase() {
  if (db) return db;

  const uri = process.env.MONGODB_URI?.trim();
  const forceMemory = process.env.USE_IN_MEMORY_DB === 'true';

  if (!uri || forceMemory) {
    isInMemory = true;
    db = new InMemoryDatabase();
    await ensureIndexes(db);
    if (!forceMemory) {
      console.warn(
        '[Database] MONGODB_URI is not set. Using in-memory database fallback (data will reset on restart).'
      );
    }
    return db;
  }

  const dbName = process.env.MONGODB_DB_NAME?.trim() || 'alarmapp';
  client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 8000,
  });

  await client.connect();
  db = client.db(dbName);
  isInMemory = false;
  await ensureIndexes(db);
  console.log(`[Database] Connected to MongoDB database "${dbName}"`);
  return db;
}

function getDatabase() {
  if (!db) {
    throw new Error('Database not initialized. Call connectDatabase() first.');
  }
  return db;
}

function getCollection(name) {
  return getDatabase().collection(name);
}

function parseId(id) {
  if (!id) return null;
  if (isInMemory) return String(id);
  if (ObjectId.isValid(id)) {
    return new ObjectId(String(id));
  }
  return String(id);
}

function isUsingInMemoryDb() {
  return isInMemory;
}

async function closeDatabase() {
  if (client) {
    await client.close();
    client = null;
  }
  db = null;
  isInMemory = false;
}

module.exports = {
  connectDatabase,
  getDatabase,
  getCollection,
  parseId,
  isUsingInMemoryDb,
  closeDatabase,
};
