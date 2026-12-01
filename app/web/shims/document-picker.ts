/* eslint-disable @typescript-eslint/no-explicit-any */

import RNFS from './react-native-fs';

interface PickedFile {
  uri: string;
  fileCopyUri: string;
  name: string;
  size: number;
  type: string;
}

function pickWithInput(
  accept: string,
  readAs: 'text' | 'none',
): Promise<PickedFile | null> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';

    const cleanup = () => {
      input.remove();
    };

    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        cleanup();
        resolve(null);
        return;
      }

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const destPath = `${RNFS.DocumentDirectoryPath}/imports/${Date.now()}_${safeName}`;

      try {
        if (readAs === 'text' || /\.(json|txt|csv)$/i.test(file.name)) {
          const text = await file.text();
          await RNFS.writeFile(destPath, text, 'utf8');
        } else {
          await RNFS.writeFile(destPath, '', 'utf8');
        }
      } catch {
        // keep going; validation will surface a friendly error
      }

      cleanup();
      resolve({
        uri: `file://${destPath}`,
        fileCopyUri: `file://${destPath}`,
        name: file.name,
        size: file.size,
        type: file.type || 'application/octet-stream',
      });
    };

    input.oncancel = () => {
      cleanup();
      resolve(null);
    };

    document.body.appendChild(input);
    input.click();
  });
}

const DocumentPicker = {
  types: {
    allFiles: '*/*',
    images: 'image/*',
    plainText: 'text/plain',
    json: 'application/json',
  },
  async pickSingle(options?: {type?: string[]}): Promise<PickedFile> {
    const accept = options?.type?.[0] || '*/*';
    const picked = await pickWithInput(accept, 'text');
    if (!picked) {
      const error = new Error('User canceled document picker') as Error & {
        code?: string;
      };
      error.code = 'DOCUMENT_PICKER_CANCELED';
      throw error;
    }
    return picked;
  },
  isCancel(error: unknown): boolean {
    return Boolean(
      error && typeof error === 'object' && (error as any).code === 'DOCUMENT_PICKER_CANCELED',
    );
  },
};

export default DocumentPicker;
