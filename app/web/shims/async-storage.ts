/* eslint-disable @typescript-eslint/no-explicit-any */

const PREFIX = 'navy-preview:async:';

function memoryFallback(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => (store.has(key) ? (store.get(key) as string) : null),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  } as Storage;
}

function storage(): Storage {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // fall through
  }
  return memoryFallback();
}

const AsyncStorage = {
  async getItem(key: string): Promise<string | null> {
    return storage().getItem(PREFIX + key);
  },
  async setItem(key: string, value: string): Promise<void> {
    storage().setItem(PREFIX + key, value);
  },
  async removeItem(key: string): Promise<void> {
    storage().removeItem(PREFIX + key);
  },
  async mergeItem(key: string, value: string): Promise<void> {
    const current = await AsyncStorage.getItem(key);
    if (!current) {
      await AsyncStorage.setItem(key, value);
      return;
    }
    try {
      const merged = {...JSON.parse(current), ...JSON.parse(value)};
      await AsyncStorage.setItem(key, JSON.stringify(merged));
    } catch {
      await AsyncStorage.setItem(key, value);
    }
  },
  async clear(): Promise<void> {
    const store = storage();
    const keys: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key?.startsWith(PREFIX)) {
        keys.push(key);
      }
    }
    keys.forEach(key => store.removeItem(key));
  },
  async getAllKeys(): Promise<string[]> {
    const store = storage();
    const keys: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key?.startsWith(PREFIX)) {
        keys.push(key.slice(PREFIX.length));
      }
    }
    return keys;
  },
  async multiGet(keys: string[]): Promise<Array<[string, string | null]>> {
    return Promise.all(
      keys.map(async key => [key, await AsyncStorage.getItem(key)] as [string, string | null]),
    );
  },
  async multiSet(pairs: Array<[string, string]>): Promise<void> {
    await Promise.all(pairs.map(([key, value]) => AsyncStorage.setItem(key, value)));
  },
  async multiRemove(keys: string[]): Promise<void> {
    await Promise.all(keys.map(key => AsyncStorage.removeItem(key)));
  },
};

export default AsyncStorage;
