import { Request } from 'express';
import fs from 'fs';
import multer, { FileFilterCallback } from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.jfif',
  '.avif',
  '.heic',
  '.heif',
]);
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15MB (fits inside MongoDB 16MB BSON doc limit)

export function getUploadDir(): string {
  return path.resolve(process.env.UPLOAD_DIR || './uploads');
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const uploadDir = getUploadDir();
    fs.mkdir(uploadDir, { recursive: true }, (err) => {
      if (err) {
        cb(err, uploadDir);
        return;
      }
      cb(null, uploadDir);
    });
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.jpg';
    cb(null, `${uuidv4()}${safeExt}`);
  },
});

function fileFilter(
  _req: Request,
  file: Express.Multer.File,
  cb: FileFilterCallback
): void {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase().trim();

  const hasImageMime = mime.startsWith('image/');
  const hasGenericMime = mime === '' || mime === 'application/octet-stream';
  const hasAllowedExt = ALLOWED_EXTENSIONS.has(ext);

  if (hasImageMime || (hasGenericMime && hasAllowedExt)) {
    cb(null, true);
    return;
  }

  const error = new Error(
    `Invalid image type (${file.mimetype || ext || 'unknown'}). Please choose a JPG, PNG, or WEBP image.`
  ) as Error & { statusCode?: number };
  error.statusCode = 400;
  cb(error);
}

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
}).single('image');

export default upload;
