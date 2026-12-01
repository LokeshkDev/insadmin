// Maps fake mobile file paths (e.g. /documents/museum_media/x.jpg) onto
// browser-loadable URLs (data: / blob:). Populated by the react-native-fs shim
// and image picker shim so <Image source={{uri: 'file://...'}} /> can render.

const STORAGE_KEY = 'preview-file-registry-v1';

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

function loadPersistedFiles(): Map<string, string> {
  const storage = getStorage();
  if (!storage) {
    return new Map();
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return new Map();
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return new Map();
    }
    return new Map(
      parsed.filter(
        entry =>
          Array.isArray(entry) &&
          typeof entry[0] === 'string' &&
          typeof entry[1] === 'string' &&
          entry[1].startsWith('data:'),
      ) as Array<[string, string]>,
    );
  } catch {
    return new Map();
  }
}

const fileMap = loadPersistedFiles();

function persistFiles(): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    const entries = Array.from(fileMap.entries()).filter(([, uri]) =>
      uri.startsWith('data:'),
    );
    storage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore quota/privacy failures; the current session still works in memory.
  }
}

function keyVariants(filePath: string): string[] {
  const raw = String(filePath || '');
  const stripped = raw.replace(/^file:\/\//i, '');
  let decoded = stripped;
  try {
    decoded = decodeURIComponent(stripped);
  } catch {
    decoded = stripped;
  }
  const noLeading = (value: string) => value.replace(/^\/+/, '');
  return Array.from(
    new Set([
      raw,
      stripped,
      decoded,
      `/${noLeading(stripped)}`,
      `/${noLeading(decoded)}`,
      noLeading(stripped),
      noLeading(decoded),
    ]),
  );
}

export function registerFile(filePath: string, uri: string): void {
  if (!filePath || !uri) {
    return;
  }
  for (const key of keyVariants(filePath)) {
    fileMap.set(key, uri);
  }
  persistFiles();
}

export function getRegisteredFile(filePath: string): string | null {
  for (const key of keyVariants(filePath)) {
    const found = fileMap.get(key);
    if (found) {
      return found;
    }
  }
  return null;
}

export function isDataUri(value: string): boolean {
  return /^data:/i.test(value);
}

export function isBlobUri(value: string): boolean {
  return /^blob:/i.test(value);
}

export function resolvePreviewUri(uri: string): string {
  if (!uri) {
    return uri;
  }
  if (/^(data:|blob:|https?:)/i.test(uri)) {
    return uri;
  }
  const mapped = getRegisteredFile(uri);
  return mapped || uri;
}
