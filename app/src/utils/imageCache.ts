import {Image, InteractionManager} from 'react-native';

export interface ImageDimensions {
  w: number;
  h: number;
}

const MAX_ASPECT_CACHE = 80;
const MAX_PREFETCH_TRACKED = 80;

const aspectCache = new Map<string, ImageDimensions>();
const inFlightAspect = new Map<string, Promise<ImageDimensions | null>>();
const prefetchedUris = new Map<string, true>();

export function normalizeImageUri(localPath?: string | null): string {
  const clean = (localPath || '').trim();
  if (!clean) {
    return '';
  }
  if (
    clean.startsWith('file://') ||
    clean.startsWith('content://') ||
    clean.startsWith('http://') ||
    clean.startsWith('https://') ||
    clean.startsWith('data:') ||
    clean.startsWith('blob:')
  ) {
    return clean;
  }
  return `file://${clean}`;
}

export function getCachedImageAspect(uri: string): ImageDimensions | null {
  if (!uri) {
    return null;
  }
  const hit = aspectCache.get(uri);
  if (!hit) {
    return null;
  }
  // Promote in LRU order
  aspectCache.delete(uri);
  aspectCache.set(uri, hit);
  return hit;
}

export function setCachedImageAspect(uri: string, w: number, h: number): void {
  if (!uri || w <= 0 || h <= 0) {
    return;
  }
  if (aspectCache.has(uri)) {
    aspectCache.delete(uri);
  } else if (aspectCache.size >= MAX_ASPECT_CACHE) {
    const oldest = aspectCache.keys().next().value;
    if (oldest) {
      aspectCache.delete(oldest);
    }
  }
  aspectCache.set(uri, {w, h});
}

export function loadImageAspect(uri: string): Promise<ImageDimensions | null> {
  if (!uri) {
    return Promise.resolve(null);
  }
  const cached = getCachedImageAspect(uri);
  if (cached) {
    return Promise.resolve(cached);
  }
  const pending = inFlightAspect.get(uri);
  if (pending) {
    return pending;
  }
  const promise = new Promise<ImageDimensions | null>(resolve => {
    Image.getSize(
      uri,
      (w, h) => {
        if (w > 0 && h > 0) {
          setCachedImageAspect(uri, w, h);
          resolve({w, h});
        } else {
          resolve(null);
        }
      },
      () => resolve(null),
    );
  }).finally(() => {
    inFlightAspect.delete(uri);
  });
  inFlightAspect.set(uri, promise);
  return promise;
}

function recordPrefetched(uri: string): void {
  if (prefetchedUris.has(uri)) {
    prefetchedUris.delete(uri);
  } else if (prefetchedUris.size >= MAX_PREFETCH_TRACKED) {
    const oldest = prefetchedUris.keys().next().value;
    if (oldest) {
      prefetchedUris.delete(oldest);
    }
  }
  prefetchedUris.set(uri, true);
}

/**
 * Staggers bounded background image prefetching after active UI animations complete,
 * preventing decode spikes and OOM on 2GB RAM devices while keeping section photos ready.
 */
export function prefetchImageBatch(
  rawUris: string[],
  concurrency = 2,
): () => void {
  const queue: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawUris) {
    const uri = normalizeImageUri(raw);
    if (!uri || seen.has(uri) || prefetchedUris.has(uri)) {
      continue;
    }
    seen.add(uri);
    queue.push(uri);
  }

  if (queue.length === 0) {
    return () => {};
  }

  let cancelled = false;
  let interactionTask: ReturnType<typeof InteractionManager.runAfterInteractions> | null =
    null;

  const startWorkers = () => {
    if (cancelled) {
      return;
    }
    let cursor = 0;
    const workerCount = Math.min(Math.max(1, concurrency), queue.length);
    const runWorker = async () => {
      while (!cancelled) {
        const idx = cursor;
        cursor += 1;
        if (idx >= queue.length) {
          return;
        }
        const uri = queue[idx];
        try {
          if (typeof Image.prefetch === 'function') {
            await Image.prefetch(uri);
          }
          recordPrefetched(uri);
        } catch {
          // Ignore individual prefetch misses
        }
      }
    };
    for (let i = 0; i < workerCount; i += 1) {
      runWorker().catch(() => undefined);
    }
  };

  interactionTask = InteractionManager.runAfterInteractions(startWorkers);

  return () => {
    cancelled = true;
    interactionTask?.cancel?.();
  };
}

/**
 * Pre-warms adjacent photos around `centerIndex` cleanly using a bounded sliding window.
 */
export function prefetchImageWindow(
  images: Array<{localPath?: string}>,
  centerIndex: number,
  radiusBefore = 1,
  radiusAfter = 2,
): () => void {
  if (!images || images.length === 0) {
    return () => {};
  }
  const targets: string[] = [];
  const start = Math.max(0, centerIndex - radiusBefore);
  const end = Math.min(images.length - 1, centerIndex + radiusAfter);
  // Warm forward slides first, then previous slide
  for (let i = centerIndex; i <= end; i += 1) {
    if (images[i]?.localPath) {
      targets.push(images[i].localPath as string);
    }
  }
  for (let i = centerIndex - 1; i >= start; i -= 1) {
    if (images[i]?.localPath) {
      targets.push(images[i].localPath as string);
    }
  }
  return prefetchImageBatch(targets, 2);
}
