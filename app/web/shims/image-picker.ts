/* eslint-disable @typescript-eslint/no-explicit-any */

interface ImageAsset {
  uri: string;
  fileName: string;
  type: string;
  fileSize: number;
  width?: number;
  height?: number;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function pickImage(): Promise<{didCancel: boolean; assets?: ImageAsset[]}> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';

    const cleanup = () => input.remove();

    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        cleanup();
        resolve({didCancel: true});
        return;
      }
      try {
        const uri = await readAsDataUrl(file);
        cleanup();
        resolve({
          didCancel: false,
          assets: [
            {
              uri,
              fileName: file.name,
              type: file.type || 'image/jpeg',
              fileSize: file.size,
            },
          ],
        });
      } catch {
        cleanup();
        resolve({didCancel: true});
      }
    };

    input.oncancel = () => {
      cleanup();
      resolve({didCancel: true});
    };

    document.body.appendChild(input);
    input.click();
  });
}

export function launchImageLibrary(
  _options?: Record<string, unknown>,
): Promise<{didCancel: boolean; assets?: ImageAsset[]}> {
  return pickImage();
}

export function launchCamera(
  _options?: Record<string, unknown>,
): Promise<{didCancel: boolean; assets?: ImageAsset[]}> {
  return pickImage();
}
