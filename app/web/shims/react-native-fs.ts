/* eslint-disable @typescript-eslint/no-explicit-any */

import {getRegisteredFile, isBlobUri, isDataUri, registerFile} from './assetRegistry';

const contents = new Map<string, string>();
const directories = new Set<string>();

export const DocumentDirectoryPath = '/documents';
export const CachesDirectoryPath = '/caches';
export const MainBundlePath = '/bundle';
export const TemporaryDirectoryPath = '/tmp';

function normalize(filePath: string): string {
  let value = String(filePath || '');
  value = value.replace(/^file:\/\//i, '');
  if (value && !value.startsWith('/')) {
    value = `/${value}`;
  }
  return value;
}

function parentOf(filePath: string): string {
  const clean = normalize(filePath);
  const index = clean.lastIndexOf('/');
  return index <= 0 ? '/' : clean.slice(0, index);
}

async function mkdir(path: string): Promise<void> {
  directories.add(normalize(path));
}

async function exists(path: string): Promise<boolean> {
  const key = normalize(path);
  return (
    contents.has(key) ||
    directories.has(key) ||
    getRegisteredFile(key) !== null
  );
}

async function readFile(path: string, _encoding?: string): Promise<string> {
  const key = normalize(path);
  if (!contents.has(key)) {
    throw new Error(`ENOENT: no such file or directory, open '${key}'`);
  }
  return contents.get(key) as string;
}

async function writeFile(
  path: string,
  content: string,
  _encoding?: string,
): Promise<void> {
  const key = normalize(path);
  contents.set(key, String(content));
  directories.add(parentOf(key));
}

async function appendFile(path: string, content: string): Promise<void> {
  const key = normalize(path);
  contents.set(key, `${contents.get(key) || ''}${content}`);
}

async function stat(path: string): Promise<{
  size: number;
  path: string;
  isFile: () => boolean;
  isDirectory: () => boolean;
}> {
  const key = normalize(path);
  if (contents.has(key)) {
    return {
      size: (contents.get(key) as string).length,
      path: key,
      isFile: () => true,
      isDirectory: () => false,
    };
  }
  if (directories.has(key)) {
    return {
      size: 0,
      path: key,
      isFile: () => false,
      isDirectory: () => true,
    };
  }
  if (getRegisteredFile(key)) {
    return {
      size: 1,
      path: key,
      isFile: () => true,
      isDirectory: () => false,
    };
  }
  throw new Error(`ENOENT: no such file or directory, stat '${key}'`);
}

async function unlink(path: string): Promise<void> {
  const key = normalize(path);
  contents.delete(key);
  directories.delete(key);
  for (const stored of Array.from(contents.keys())) {
    if (stored.startsWith(`${key}/`)) {
      contents.delete(stored);
    }
  }
  for (const dir of Array.from(directories)) {
    if (dir.startsWith(`${key}/`)) {
      directories.delete(dir);
    }
  }
}

async function copyFile(from: string, to: string): Promise<void> {
  const target = normalize(to);
  if (isDataUri(from) || isBlobUri(from) || /^https?:/i.test(from)) {
    contents.set(target, 'binary');
    registerFile(target, from);
    directories.add(parentOf(target));
    return;
  }
  const source = normalize(from);
  if (contents.has(source)) {
    contents.set(target, contents.get(source) as string);
  } else {
    const mapped = getRegisteredFile(source);
    if (mapped) {
      contents.set(target, 'binary');
      registerFile(target, mapped);
    } else {
      throw new Error(`copyFile source not found: ${source}`);
    }
  }
  directories.add(parentOf(target));
}

async function read(
  path: string,
  length = 0,
  position = 0,
  _encoding?: string,
): Promise<string> {
  const value = await readFile(path);
  return value.substr(position, length);
}

function downloadFile(options: {
  fromUrl: string;
  toFile: string;
  headers?: Record<string, string>;
  begin?: () => void;
  progress?: (data: {bytesWritten: number; contentLength: number}) => void;
}): {jobId: number; promise: Promise<{statusCode: number; bytesWritten: number; jobId: number}>; stop: () => void} {
  const jobId = Math.floor(Math.random() * 1_000_000);
  let stopped = false;

  const promise = fetch(options.fromUrl, {headers: options.headers})
    .then(async response => {
      if (stopped) {
        return {statusCode: 0, bytesWritten: 0, jobId};
      }
      const buffer = await response.arrayBuffer();
      const contentType =
        response.headers.get('content-type') || 'application/octet-stream';
      const target = normalize(options.toFile);
      directories.add(parentOf(target));

      if (contentType.startsWith('image/')) {
        const blob = new Blob([buffer], {type: contentType});
        const url = URL.createObjectURL(blob);
        contents.set(target, 'binary');
        registerFile(target, url);
        registerFile(options.toFile, url);
      } else {
        try {
          contents.set(target, new TextDecoder().decode(buffer));
        } catch {
          contents.set(target, '');
        }
      }

      options.begin?.();
      options.progress?.({
        bytesWritten: buffer.byteLength,
        contentLength: buffer.byteLength,
      });

      return {
        statusCode: response.status,
        bytesWritten: buffer.byteLength,
        jobId,
      };
    });

  return {
    jobId,
    promise,
    stop: () => {
      stopped = true;
    },
  };
}

const RNFS = {
  DocumentDirectoryPath,
  CachesDirectoryPath,
  MainBundlePath,
  TemporaryDirectoryPath,
  mkdir,
  exists,
  readFile,
  writeFile,
  appendFile,
  stat,
  unlink,
  copyFile,
  read,
  downloadFile,
};

export default RNFS;

export function registerPreviewFile(filePath: string, uri: string): void {
  contents.set(normalize(filePath), 'binary');
  directories.add(parentOf(filePath));
  registerFile(filePath, uri);
}
