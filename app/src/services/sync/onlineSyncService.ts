import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import RNFS from 'react-native-fs';
import NetInfo from '@react-native-community/netinfo';
import {openRealm} from '../db/realmConfig';
import {getContentVersion, seedInitialData} from '../db/realmQueries';
import {useContentStore} from '../../store/contentStore';
import {useSettingsStore} from '../../store/settingsStore';
import {resolveSelectedIndianVoiceId} from '../tts/narrationConfig';
import {ttsService} from '../tts/ttsService';
import {
  backupCurrentContent,
  replaceContentFromBundle,
  rollbackContent,
  validatePackageFile,
} from './packageValidator';

export interface UpdateCheckResult {
  hasUpdate: boolean;
  latestVersion: string;
  downloadUrl: string;
  checksum: string;
}

export interface SyncResult {
  success: boolean;
  version?: string;
  imageCount?: number;
  message?: string;
  error?: string;
}

export interface SyncLogEntry {
  id: string;
  timestamp: string;
  event: string;
  status: 'info' | 'success' | 'error';
}

export const SYNC_LOG_KEY = 'navy_museum_sync_logs';

const REQUEST_TIMEOUT_MS = 60000;

const COMMON_HEADERS = {
  'ngrok-skip-browser-warning': '1',
  Accept: 'application/json',
};

let autoSyncInFlight = false;

export function formatVersion(version?: string | null): string {
  if (!version) {
    return 'v1.0.0';
  }
  const clean = version.trim();
  if (
    clean === 'Unknown' ||
    clean === 'Offline' ||
    clean === 'Unreachable' ||
    clean === 'N/A'
  ) {
    return clean;
  }
  return /^v/i.test(clean) ? clean : `v${clean}`;
}

export async function appendSyncLog(
  event: string,
  status: SyncLogEntry['status'],
): Promise<SyncLogEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(SYNC_LOG_KEY);
    const prev = raw ? (JSON.parse(raw) as SyncLogEntry[]) : [];
    const entry: SyncLogEntry = {
      id: `${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toLocaleTimeString(),
      event,
      status,
    };
    const next = [entry, ...prev].slice(0, 10);
    await AsyncStorage.setItem(SYNC_LOG_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

function normalizeBaseUrl(serverUrl: string): string {
  let clean = serverUrl.trim().replace(/\/+$/, '');
  clean = clean
    .replace(/\/admin(\/(login|dashboard))?$/i, '')
    .replace(/\/api$/i, '');
  if (clean && !/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  return clean;
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 2): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (i < attempts - 1) {
        await delay(2000);
      }
    }
  }
  throw lastError;
}

function formatSyncError(err: unknown, serverUrl: string): string {
  const rawMsg =
    err instanceof Error ? err.message : 'Online synchronization failed.';
  const lower = rawMsg.toLowerCase();
  if (
    lower.includes('network error') ||
    lower.includes('5000ms') ||
    lower.includes('timeout') ||
    lower.includes('etimedout') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound')
  ) {
    return `${rawMsg} — Tablet cannot reach ${serverUrl}. Check that the tablet's Wi-Fi has working internet (not paused/blocked by the router) and try again.`;
  }
  return rawMsg;
}

export async function checkForUpdates(
  serverUrl: string,
  currentVersion: string,
): Promise<UpdateCheckResult> {
  const baseUrl = normalizeBaseUrl(serverUrl);
  try {
    const response = await axios.get<{
      hasUpdate?: boolean;
      latestVersion?: string;
      version?: string;
      downloadUrl?: string;
      checksum?: string;
    }>(`${baseUrl}/api/sync/check`, {
      params: {version: currentVersion},
      headers: COMMON_HEADERS,
      timeout: REQUEST_TIMEOUT_MS,
    });

    const data = response.data;
    const latestVersion = data.latestVersion || data.version || currentVersion;
    const downloadUrl = data.downloadUrl
      ? data.downloadUrl.startsWith('http')
        ? data.downloadUrl
        : `${baseUrl}${data.downloadUrl.startsWith('/') ? '' : '/'}${data.downloadUrl}`
      : `${baseUrl}/api/sync/bundle`;
    const checksum = data.checksum || '';
    const hasUpdate =
      typeof data.hasUpdate === 'boolean'
        ? data.hasUpdate
        : latestVersion !== currentVersion;

    return {
      hasUpdate,
      latestVersion,
      downloadUrl,
      checksum,
    };
  } catch (err) {
    throw new Error(formatSyncError(err, baseUrl));
  }
}

export async function downloadPackage(
  url: string,
  destPath: string,
  onProgress: (pct: number) => void,
): Promise<void> {
  onProgress(0);
  try {
    const response = await withRetry(() =>
      axios.get(url, {
        headers: COMMON_HEADERS,
        timeout: REQUEST_TIMEOUT_MS,
        responseType: 'text',
        transformResponse: [data => data],
      }),
    );
    const bodyText =
      typeof response.data === 'string'
        ? response.data
        : JSON.stringify(response.data);
    await RNFS.writeFile(destPath, bodyText, 'utf8');
    onProgress(100);
    return;
  } catch {
    // Fall back to RNFS native downloader with 60s timeouts
  }

  const downloadTask = RNFS.downloadFile({
    fromUrl: url,
    toFile: destPath,
    headers: COMMON_HEADERS,
    connectionTimeout: REQUEST_TIMEOUT_MS,
    readTimeout: REQUEST_TIMEOUT_MS,
    progressDivider: 5,
    begin: () => {
      onProgress(5);
    },
    progress: res => {
      if (res.contentLength > 0) {
        const pct = Math.min(
          100,
          Math.round((res.bytesWritten / res.contentLength) * 100),
        );
        onProgress(pct);
      }
    },
  });

  const result = await downloadTask.promise;
  if (result.statusCode < 200 || result.statusCode >= 300) {
    throw new Error(`Download failed with HTTP ${result.statusCode}`);
  }
  onProgress(100);
}

interface SyncImageEntry {
  _id: string;
  infoPointId?: string;
  sectionId?: string;
  filename?: string;
  localPath?: string;
  downloadUrl?: string;
  caption?: string;
  displayOrder?: number;
  linkedSentenceIndex?: number | null;
  linkedEndSentenceIndex?: number | null;
  autoCloseOnEnd?: boolean;
  highlightX?: number | null;
  highlightY?: number | null;
  highlightW?: number | null;
  highlightH?: number | null;
  highlightLabel?: string;
  highlightMarks?: Array<{
    x: number;
    y: number;
    w: number;
    h: number;
    label?: string;
    arrowAngle?: number;
  }>;
  updatedAt?: string;
}

interface SyncAudioClipEntry {
  text: string;
  hash: string;
  voice?: string;
  downloadUrl?: string;
}

const VOICE_CACHE_DIR = `${RNFS.DocumentDirectoryPath}/museum_voice`;

function getVoiceIndexPathForActivePref(): string {
  const voiceId = resolveSelectedIndianVoiceId(
    useSettingsStore.getState().voicePreference,
  ).replace(/[^a-zA-Z0-9_-]/g, '');
  return `${VOICE_CACHE_DIR}/voice_index_${voiceId || 'en-IN-NeerjaNeural'}.json`;
}

async function downloadVoiceClips(
  baseUrl: string,
  clips: SyncAudioClipEntry[],
): Promise<number> {
  if (clips.length === 0) {
    return 0;
  }

  await RNFS.mkdir(VOICE_CACHE_DIR);
  const targetIndexPath = getVoiceIndexPathForActivePref();
  let voiceMap: Record<string, string> = {};
  try {
    if (await RNFS.exists(targetIndexPath)) {
      const raw = await RNFS.readFile(targetIndexPath, 'utf8');
      voiceMap = JSON.parse(raw) as Record<string, string>;
    }
  } catch {
    voiceMap = {};
  }

  let downloadedCount = 0;
  for (const clip of clips) {
    if (!clip.text || !clip.hash) {
      continue;
    }
    const cleanText = clip.text.replace(/\s+/g, ' ').trim();
    const safeHash = clip.hash.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanText || !safeHash) {
      continue;
    }
    const localDest = `${VOICE_CACHE_DIR}/${safeHash}.mp3`;
    const alreadyExists = await RNFS.exists(localDest);
    if (alreadyExists) {
      const stat = await RNFS.stat(localDest).catch(() => null);
      if (stat && Number(stat.size) > 0) {
        voiceMap[cleanText] = localDest;
        downloadedCount += 1;
        continue;
      }
    }

    const remoteUrl = clip.downloadUrl
      ? clip.downloadUrl.startsWith('http')
        ? clip.downloadUrl
        : `${baseUrl}${clip.downloadUrl.startsWith('/') ? '' : '/'}${clip.downloadUrl}`
      : `${baseUrl}/api/voice/${encodeURIComponent(safeHash)}.mp3`;

    try {
      const res = await withRetry(async () => {
        const dl = RNFS.downloadFile({
          fromUrl: remoteUrl,
          toFile: localDest,
          connectionTimeout: REQUEST_TIMEOUT_MS,
          readTimeout: REQUEST_TIMEOUT_MS,
          headers: COMMON_HEADERS,
        });
        const dlRes = await dl.promise;
        if (dlRes.statusCode < 200 || dlRes.statusCode >= 300) {
          throw new Error(`Voice HTTP ${dlRes.statusCode}`);
        }
        return dlRes;
      });
      if (res.statusCode >= 200 && res.statusCode < 300) {
        voiceMap[cleanText] = localDest;
        downloadedCount += 1;
      }
    } catch {
      // Skip individual missing/failed voice clip without aborting sync
    }
  }

  await RNFS.writeFile(
    targetIndexPath,
    JSON.stringify(voiceMap),
    'utf8',
  ).catch(() => undefined);

  return downloadedCount;
}

async function downloadBundleImages(
  baseUrl: string,
  images: SyncImageEntry[],
  onProgress: (pct: number) => void,
): Promise<SyncImageEntry[]> {
  if (images.length === 0) {
    return [];
  }

  const mediaDir = `${RNFS.DocumentDirectoryPath}/museum_media`;
  await RNFS.mkdir(mediaDir);

  const resolved: SyncImageEntry[] = new Array(images.length);
  const inFlightByDest = new Map<string, Promise<string | null>>();
  let completedCount = 0;
  let nextIdx = 0;

  const downloadUniqueDest = (
    localDest: string,
    remoteUrl: string,
  ): Promise<string | null> => {
    const existing = inFlightByDest.get(localDest);
    if (existing) {
      return existing;
    }
    const task = (async () => {
      try {
        const res = await withRetry(async () => {
          const dl = RNFS.downloadFile({
            fromUrl: remoteUrl,
            toFile: localDest,
            connectionTimeout: REQUEST_TIMEOUT_MS,
            readTimeout: REQUEST_TIMEOUT_MS,
            headers: {
              'ngrok-skip-browser-warning': '1',
            },
          });
          const dlRes = await dl.promise;
          if (dlRes.statusCode < 200 || dlRes.statusCode >= 300) {
            throw new Error(`Image HTTP ${dlRes.statusCode}`);
          }
          return dlRes;
        });
        if (res.statusCode >= 200 && res.statusCode < 300) {
          const stat = await RNFS.stat(localDest).catch(() => null);
          if (stat && Number(stat.size) > 0) {
            return localDest;
          }
        }
      } catch {
        if (await RNFS.exists(localDest)) {
          return localDest;
        }
      }
      return null;
    })();
    inFlightByDest.set(localDest, task);
    return task;
  };

  const workerCount = Math.min(3, images.length);
  const runWorker = async () => {
    while (true) {
      const i = nextIdx;
      nextIdx += 1;
      if (i >= images.length) {
        return;
      }
      const img = images[i];
      const safeFilename = (
        img.filename || `img_${img._id || i}_${Date.now()}.jpg`
      ).replace(/[^a-zA-Z0-9._-]/g, '_');
      const localDest = `${mediaDir}/${safeFilename}`;

      const remoteUrl = img.downloadUrl
        ? img.downloadUrl.startsWith('http')
          ? img.downloadUrl
          : `${baseUrl}${img.downloadUrl.startsWith('/') ? '' : '/'}${img.downloadUrl}`
        : `${baseUrl}/uploads/${encodeURIComponent(safeFilename)}`;

      const finalPath = await downloadUniqueDest(localDest, remoteUrl);
      if (finalPath) {
        resolved[i] = {
          ...img,
          localPath: finalPath,
        };
      }
      completedCount += 1;
      onProgress(Math.round((completedCount / images.length) * 100));
    }
  };

  await Promise.all(Array.from({length: workerCount}, () => runWorker()));
  return resolved.filter(Boolean);
}

export async function syncNow(
  serverUrl: string,
  onProgress?: (pct: number) => void,
): Promise<SyncResult> {
  const tempPath = `${RNFS.CachesDirectoryPath}/online_content_bundle.json`;
  const report = (pct: number) => {
    if (onProgress) {
      onProgress(pct);
    }
  };

  try {
    const baseUrl = normalizeBaseUrl(serverUrl);
    if (!baseUrl) {
      return {
        success: false,
        error: 'Please enter a valid public sync server URL.',
      };
    }

    const netState = await NetInfo.fetch();
    if (!netState.isConnected) {
      return {
        success: false,
        error: 'Device is offline. Connect to Wi-Fi/internet or use USB Import.',
      };
    }

    await openRealm();
    seedInitialData();

    report(5);
    const current = getContentVersion();
    const currentVersion = current?.version ?? '1.0.0';
    const checkInfo = await checkForUpdates(baseUrl, currentVersion);

    await backupCurrentContent();
    report(15);

    const rawBundleUrl = checkInfo.downloadUrl || `${baseUrl}/api/sync/bundle`;
    const activeVoiceId = resolveSelectedIndianVoiceId(
      useSettingsStore.getState().voicePreference,
    );
    const sep = rawBundleUrl.includes('?') ? '&' : '?';
    const bundleUrl = `${rawBundleUrl}${sep}voice=${encodeURIComponent(activeVoiceId)}`;
    await downloadPackage(bundleUrl, tempPath, pct => {
      report(15 + Math.round(pct * 0.25));
    });

    const validation = await validatePackageFile(tempPath);
    if (!validation.valid || !validation.contentData) {
      await RNFS.unlink(tempPath).catch(() => undefined);
      return {
        success: false,
        error: validation.error || 'Downloaded bundle failed validation.',
      };
    }

    const rawImages = Array.isArray(validation.contentData.images)
      ? (validation.contentData.images as SyncImageEntry[])
      : [];

    const rawSectionImages = Array.isArray(validation.contentData.sectionImages)
      ? (validation.contentData.sectionImages as SyncImageEntry[])
      : [];

    const rawAudioClips = Array.isArray(validation.contentData.audioClips)
      ? (validation.contentData.audioClips as SyncAudioClipEntry[])
      : [];

    report(45);
    const downloadedImages = await downloadBundleImages(
      baseUrl,
      rawImages,
      pct => {
        report(45 + Math.round(pct * 0.30));
      },
    );

    const downloadedSectionImages = await downloadBundleImages(
      baseUrl,
      rawSectionImages,
      () => undefined,
    );

    report(82);
    const compatibleAudioClips = rawAudioClips.filter(
      clip => !clip.voice || clip.voice === activeVoiceId,
    );
    let syncedVoiceCount = await downloadVoiceClips(
      baseUrl,
      compatibleAudioClips,
    ).catch(() => 0);
    if (syncedVoiceCount === 0) {
      const packFallback = await ttsService
        .downloadIndianVoicePack(activeVoiceId, baseUrl)
        .catch(() => ({success: false, clipCount: 0}));
      if (packFallback.clipCount > syncedVoiceCount) {
        syncedVoiceCount = packFallback.clipCount;
      }
    }

    const authoritativeVersion =
      checkInfo?.latestVersion || validation.version || `v${Date.now()}`;

    const finalBundle: Record<string, unknown> = {
      ...validation.contentData,
      version: authoritativeVersion,
      images: downloadedImages,
      sectionImages: downloadedSectionImages,
    };

    report(90);
    const realm = await openRealm();
    try {
      replaceContentFromBundle(finalBundle, realm);
    } catch (applyErr) {
      await rollbackContent(realm);
      throw applyErr;
    } finally {
      await RNFS.unlink(tempPath).catch(() => undefined);
    }

    const now = new Date().toISOString();
    useSettingsStore.getState().setLastSyncAt(now);
    useContentStore.getState().bumpContentRevision();
    await ttsService.reloadVoiceIndex().catch(() => undefined);

    report(100);
    return {
      success: true,
      version: authoritativeVersion,
      imageCount: downloadedImages.length,
      message: `Synced ${formatVersion(authoritativeVersion)} (${downloadedImages.length} images, ${syncedVoiceCount} voice clips saved offline).`,
    };
  } catch (err) {
    return {success: false, error: formatSyncError(err, serverUrl)};
  }
}

/**
 * Checks the configured sync URL whenever Wi-Fi / internet connects and
 * automatically downloads + applies any newly published version in the background.
 */
export async function autoSyncIfNeeded(
  serverUrl?: string,
): Promise<SyncResult | null> {
  if (autoSyncInFlight) {
    return null;
  }

  const targetUrl = (
    serverUrl || useSettingsStore.getState().serverUrl || ''
  ).trim();
  if (!targetUrl) {
    return null;
  }

  autoSyncInFlight = true;
  try {
    const netState = await NetInfo.fetch();
    if (!netState.isConnected) {
      return null;
    }

    await openRealm();
    seedInitialData();

    const currentVersion = getContentVersion()?.version ?? '1.0.0';
    const check = await checkForUpdates(targetUrl, currentVersion);
    if (!check.hasUpdate) {
      return null;
    }

    useContentStore.getState().setIsAutoSyncing(true);
    await appendSyncLog(
      `Auto-sync detected update ${formatVersion(check.latestVersion)}...`,
      'info',
    );

    const res = await syncNow(targetUrl);
    if (res.success) {
      await appendSyncLog(
        res.message || `Auto-synced ${formatVersion(res.version)}.`,
        'success',
      );
    } else {
      await appendSyncLog(
        `Auto-sync failed: ${res.error || 'Unknown error'}`,
        'error',
      );
    }
    return res;
  } catch {
    return null;
  } finally {
    useContentStore.getState().setIsAutoSyncing(false);
    autoSyncInFlight = false;
  }
}
