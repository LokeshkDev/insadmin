const PREFIX = 'navy-preview:secure:';

const EncryptedStorage = {
  async setItem(key: string, value: string): Promise<void> {
    try {
      window.localStorage.setItem(PREFIX + key, value);
    } catch {
      // ignore storage failures
    }
  },
  async getItem(key: string): Promise<string | null> {
    try {
      return window.localStorage.getItem(PREFIX + key);
    } catch {
      return null;
    }
  },
  async removeItem(key: string): Promise<void> {
    try {
      window.localStorage.removeItem(PREFIX + key);
    } catch {
      // ignore
    }
  },
  async clear(): Promise<void> {
    try {
      const keys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (key?.startsWith(PREFIX)) {
          keys.push(key);
        }
      }
      keys.forEach(key => window.localStorage.removeItem(key));
    } catch {
      // ignore
    }
  },
};

export default EncryptedStorage;
