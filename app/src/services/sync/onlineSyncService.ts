import axios from 'axios';
import RNFS from 'react-native-fs';
import NetInfo from '@react-native-community/netinfo';
import {getRealm} from '../db/realmConfig';
import {getContentVersion} from '../db/realmQueries';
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

const COMMON_HEADERS = {
  'ngrok-skip-browser-warning': '1',
  Accept: 'application/json',
};

function normalizeBaseUrl(serverUrl: string): string {
  let clean = serverUrl.trim().replace(/\/+$/, '');
  clean = clean.replace(/\/admin$/i, '').replace(/\/api$/i, '');
  if (clean && !/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  return clean;
}

export async function checkForUpdates(
  serverUrl: string,
  currentVersion: string,
): Promise<UpdateCheckResult> {
  const baseUrl = normalizeBaseUrl(serverUrl);
  const response = await axios.get<{
    hasUpdate?: boolean;
    latestVersion?: string;
    version?: string;
    downloadUrl?: string;
    checksum?: string;
  }>(`${baseUrl}/api/sync/check`, {
    params: {version: currentVersion},
    headers: COMMON_HEADERS,
    timeout: 12000,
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
}

export async function downloadPackage(
  url: string,
  destPath: string,
  onProgress: (pct: number) => void,
): Promise<void> {
  onProgress(0);
  const downloadTask = RNFS.downloadFile({
    fromUrl: url,
    toFile: destPath,
    headers: COMMON_HEADERS,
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
  infoPointId: string;
  filename?: string;
  localPath?: string;
  downloadUrl?: string;
  caption?: string;
  displayOrder?: number;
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

  const resolved: SyncImageEntry[] = [];
  for (let i = 0; i < images.length; i += 1) {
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

    const dl = RNFS.downloadFile({
      fromUrl: remoteUrl,
      toFile: localDest,
      headers: {
        'ngrok-skip-browser-warning': '1',
      },
    });
    const res = await dl.promise;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      resolved.push({
        ...img,
        localPath: localDest,
      });
    } else if (await RNFS.exists(localDest)) {
      resolved.push({
        ...img,
        localPath: localDest,
      });
    }
    onProgress(Math.round(((i + 1) / images.length) * 100));
  }

  return resolved;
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

    report(5);
    const current = getContentVersion();
    const currentVersion = current?.version ?? '1.0.0';
    await checkForUpdates(baseUrl, currentVersion).catch(() => undefined);

    await backupCurrentContent();
    report(15);

    const bundleUrl = `${baseUrl}/api/sync/bundle`;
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

    report(45);
    const downloadedImages = await downloadBundleImages(
      baseUrl,
      rawImages,
      pct => {
        report(45 + Math.round(pct * 0.4));
      },
    );

    const finalBundle: Record<string, unknown> = {
      ...validation.contentData,
      images: downloadedImages,
    };

    report(90);
    const realm = getRealm();
    try {
      replaceContentFromBundle(finalBundle, realm);
    } catch (applyErr) {
      await rollbackContent(realm);
      throw applyErr;
    } finally {
      await RNFS.unlink(tempPath).catch(() => undefined);
    }

    report(100);
    const syncedVersion = validation.version || `live-${Date.now()}`;
    return {
      success: true,
      version: syncedVersion,
      imageCount: downloadedImages.length,
      message: `Synced v${syncedVersion} (${downloadedImages.length} images saved offline).`,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Online synchronization failed.';
    return {success: false, error: message};
  }
}
