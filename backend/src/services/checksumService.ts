import crypto from 'crypto';
import fs from 'fs';

export function computeChecksum(filepath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filepath);

    stream.on('data', (chunk) => {
      hash.update(chunk);
    });

    stream.on('end', () => {
      resolve(hash.digest('hex'));
    });

    stream.on('error', (err) => {
      reject(err);
    });
  });
}

export async function verifyChecksum(
  filepath: string,
  expected: string
): Promise<boolean> {
  const normalizedExpected = expected.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalizedExpected)) {
    return false;
  }

  const actual = await computeChecksum(filepath);
  const actualBuf = Buffer.from(actual, 'hex');
  const expectedBuf = Buffer.from(normalizedExpected, 'hex');

  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}
