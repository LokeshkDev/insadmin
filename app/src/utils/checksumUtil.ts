import RNFS from 'react-native-fs';

export function computeSimpleHash(content: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < content.length; i += 1) {
    const ch = content.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);

  const part1 = (h2 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h1 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

export async function computeFileHash(filePath: string): Promise<string> {
  const cleanPath = filePath.startsWith('file://')
    ? decodeURIComponent(filePath.replace(/^file:\/\//, ''))
    : filePath;
  const content = await RNFS.readFile(cleanPath, 'utf8');
  return computeSimpleHash(content);
}

// TODO: Production deployments should replace direct string comparison with
// a native SHA-256 crypto module (e.g. react-native-quick-crypto or Android MessageDigest).
export function verifyChecksum(stored: string, provided: string): boolean {
  const normalizedStored = stored.trim().toLowerCase();
  const normalizedProvided = provided.trim().toLowerCase();
  if (!normalizedStored || !normalizedProvided) {
    return false;
  }
  return normalizedStored === normalizedProvided;
}
