/* eslint-disable @typescript-eslint/no-explicit-any */

// Minimal in-memory Realm replacement for the browser preview.
// Implements only the subset of the Realm API used by the app:
//   objects().sorted().filtered(), objectForPrimaryKey, write, create, delete,
//   BSON.ObjectId, UpdateMode.

type Row = Record<string, any>;

export class ObjectId {
  readonly value: string;

  constructor(value?: string) {
    this.value = value || generateObjectId();
  }

  toString(): string {
    return this.value;
  }

  toHexString(): string {
    return this.value;
  }

  equals(other: unknown): boolean {
    return String(other) === this.value;
  }

  toJSON(): string {
    return this.value;
  }
}

function generateObjectId(): string {
  let id = '';
  for (let i = 0; i < 24; i += 1) {
    id += Math.floor(Math.random() * 16).toString(16);
  }
  return id;
}

const STORAGE_PREFIX = 'preview-realm-v1:';

function getStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    return localStorage;
  } catch {
    return null;
  }
}

function attachQueryHelpers(rows: Row[]): Row[] {
  const result = rows.slice();

  Object.defineProperty(result, 'sorted', {
    enumerable: false,
    configurable: true,
    value(field: string, reverse?: boolean) {
      const copy = result.slice();
      copy.sort((a, b) => {
        const av = a[field];
        const bv = b[field];
        if (typeof av === 'number' && typeof bv === 'number') {
          return av - bv;
        }
        return String(av).localeCompare(String(bv));
      });
      if (reverse) {
        copy.reverse();
      }
      return attachQueryHelpers(copy);
    },
  });

  Object.defineProperty(result, 'filtered', {
    enumerable: false,
    configurable: true,
    value(query: string, ...args: unknown[]) {
      const clauses = String(query)
        .split('&&')
        .map(clause => clause.trim())
        .filter(Boolean);
      const parsed = clauses.map(clause => {
        const match = clause.match(/^([A-Za-z0-9_.]+)\s*==\s*\$(\d+)$/);
        if (!match) {
          return null;
        }
        return {field: match[1], index: Number(match[2])};
      });
      const filtered = result.filter(row =>
        parsed.every(condition => {
          if (!condition) {
            return true;
          }
          return String(row[condition.field]) === String(args[condition.index]);
        }),
      );
      return attachQueryHelpers(filtered);
    },
  });

  return result;
}

export const UpdateMode = {
  Never: 0,
  Modified: 1,
  All: 2,
};

export interface RealmConfig {
  schema?: Array<{name: string}>;
  schemaVersion?: number;
  onMigration?: (...args: unknown[]) => void;
}

export default class Realm {
  static BSON = {ObjectId};
  static UpdateMode = UpdateMode;
  static ObjectId = ObjectId;

  private stores = new Map<string, Row[]>();
  private rowSchema = new WeakMap<object, string>();
  private closed = false;

  static async open(config: RealmConfig): Promise<Realm> {
    return new Realm(config);
  }

  constructor(config?: RealmConfig) {
    config?.schema?.forEach(schema => {
      if (!this.stores.has(schema.name)) {
        this.stores.set(schema.name, []);
      }
      this.hydrateStore(schema.name);
    });
  }

  private hydrateStore(name: string): void {
    const storage = getStorage();
    if (!storage) {
      return;
    }
    try {
      const raw = storage.getItem(`${STORAGE_PREFIX}${name}`);
      if (!raw) {
        return;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return;
      }
      const rows = parsed
        .filter(item => item && typeof item === 'object')
        .map(item => {
          const row = {...(item as Row)};
          this.rowSchema.set(row, name);
          return row;
        });
      this.stores.set(name, rows);
    } catch {
      // Ignore corrupt preview storage and fall back to a clean in-memory store.
    }
  }

  private persistStore(name: string): void {
    const storage = getStorage();
    if (!storage) {
      return;
    }
    try {
      storage.setItem(
        `${STORAGE_PREFIX}${name}`,
        JSON.stringify(this.stores.get(name) || []),
      );
    } catch {
      // Quota or privacy-mode failures should never break the in-memory store.
    }
  }

  private persistAll(): void {
    for (const name of this.stores.keys()) {
      this.persistStore(name);
    }
  }

  get isClosed(): boolean {
    return this.closed;
  }

  objects(name: string): Row[] {
    return attachQueryHelpers(this.stores.get(name) || []);
  }

  objectForPrimaryKey(name: string, primaryKey: unknown): Row | null {
    if (primaryKey === undefined || primaryKey === null) {
      return null;
    }
    const wanted = String(primaryKey);
    const store = this.stores.get(name) || [];
    return store.find(row => String(row._id) === wanted) || null;
  }

  create(name: string, record: Row, _updateMode?: number): Row {
    const store = this.stores.get(name) || [];
    this.stores.set(name, store);

    if (record && record._id !== undefined && record._id !== null) {
      const wanted = String(record._id);
      const existing = store.find(row => String(row._id) === wanted);
      if (existing) {
        Object.keys(record).forEach(key => {
          if (record[key] !== undefined) {
            existing[key] = record[key];
          }
        });
        this.persistStore(name);
        return existing;
      }
    }

    const row: Row = {...record};
    if (row._id === undefined) {
      row._id = generateObjectId();
    }
    store.push(row);
    this.rowSchema.set(row, name);
    this.persistStore(name);
    return row;
  }

  delete(target: Row | Row[] | null | undefined): void {
    if (!target) {
      return;
    }
    const items: Row[] = Array.isArray(target) ? target : [target];
    const touched = new Set<string>();
    for (const item of items) {
      const schema = this.rowSchema.get(item);
      if (!schema) {
        continue;
      }
      const store = this.stores.get(schema);
      if (!store) {
        continue;
      }
      const index = store.indexOf(item);
      if (index >= 0) {
        store.splice(index, 1);
      }
      this.rowSchema.delete(item);
      touched.add(schema);
    }
    touched.forEach(name => this.persistStore(name));
  }

  write<T>(callback: () => T): T {
    const result = callback();
    this.persistAll();
    return result;
  }

  close(): void {
    this.closed = true;
  }
}
