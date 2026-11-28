import DocumentPicker from 'react-native-document-picker';
import {getRealm} from '../db/realmConfig';
import {
  applyContentJSON,
  backupCurrentContent,
  rollbackContent,
  validatePackageFile,
} from './packageValidator';

export interface UsbImportResult {
  success: boolean;
  version?: string;
  error?: string;
}

export async function pickPackageFile(): Promise<string | null> {
  try {
    const picked = await DocumentPicker.pickSingle({
      type: [DocumentPicker.types.allFiles],
      copyTo: 'cachesDirectory',
    });
    return picked.fileCopyUri || picked.uri || null;
  } catch (err) {
    if (DocumentPicker.isCancel(err)) {
      return null;
    }
    throw err;
  }
}

export async function importPackage(
  filePath: string,
  onProgress?: (pct: number) => void,
): Promise<UsbImportResult> {
  const report = (pct: number) => {
    if (onProgress) {
      onProgress(pct);
    }
  };

  try {
    report(15);
    const validation = await validatePackageFile(filePath);
    if (!validation.valid || !validation.contentData) {
      return {
        success: false,
        error: validation.error || 'Selected package is invalid.',
      };
    }

    report(45);
    await backupCurrentContent();

    report(75);
    const realm = getRealm();
    try {
      applyContentJSON(validation.contentData, realm);
    } catch (applyErr) {
      await rollbackContent(realm);
      throw applyErr;
    }

    report(100);
    return {
      success: true,
      version: validation.version,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'USB package import failed.';
    return {success: false, error: message};
  }
}
