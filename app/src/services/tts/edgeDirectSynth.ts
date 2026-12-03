/**
 * Pure-JS client for free Microsoft Edge Neural TTS (`hi-IN-MadhurNeural` for Himesh en-IN).
 *
 * Used by the tablet app whenever the configured backend server does not yet expose
 * the requested voice profile (`en-IN-HimeshNeural`), so free internet voices
 * work immediately over Wi-Fi/Metro without waiting for a server redeploy.
 */

const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const WSS_URL =
  'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1';
const EDGE_COPYRIGHT =
  'Copyright (C) Microsoft Corporation. All rights reserved.';

const SWAP_FIRST_WORD = {
  swappedWord: 0xef0569fb,
  swappedSum: 0x76f50f34,
  swappedProduct: 0xc3efea97,
};
const SWAP_SECOND_WORD = {
  swappedWord: 0xc31713db,
  swappedSum: 0x1881ce3c,
  swappedProduct: 0x35bd1ec9,
};
const MIX_FIRST_WORD = [0xcf98b111, 0x87085b9f, 0x12ceb96d, 0x257e1d83];
const MIX_SECOND_WORD = [0xa27416f5, 0xd38396ff, 0x7c932b89, 0xbfa49f69];

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

function utf8Encode(str: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i += 1) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
        bytes.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f),
        );
      } else {
        bytes.push(0xef, 0xbf, 0xbd);
      }
    } else {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

function sha256Bytes(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
    0x1f83d9ab, 0x5be0cd19,
  ];
  const w = new Int32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getInt32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }

    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;

      hh = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }

    h[0] = (h[0] + a) | 0;
    h[1] = (h[1] + b) | 0;
    h[2] = (h[2] + c) | 0;
    h[3] = (h[3] + d) | 0;
    h[4] = (h[4] + e) | 0;
    h[5] = (h[5] + f) | 0;
    h[6] = (h[6] + g) | 0;
    h[7] = (h[7] + hh) | 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i += 1) {
    outView.setUint32(i * 4, h[i] >>> 0, false);
  }
  return out;
}

function swapHalves(value: number): number {
  return ((value << 16) | (value >>> 16)) >>> 0;
}

function swapTerm(
  word: number,
  key: number,
  multipliers: {swappedWord: number; swappedSum: number; swappedProduct: number},
): number {
  const sum =
    Math.imul(word, key) + Math.imul(swapHalves(word), multipliers.swappedWord);
  const product = Math.imul(swapHalves(sum), multipliers.swappedSum) >>> 0;
  return (
    (Math.imul(swapHalves(product), multipliers.swappedProduct) + product) >>> 0
  );
}

function swapAndMultiply(value: number, multipliers: number[]): number {
  let acc = value;
  for (const m of multipliers) {
    acc = Math.imul(swapHalves(acc), m) >>> 0;
  }
  return acc;
}

function cs64(message: Uint8Array, digest: Uint8Array): Uint8Array {
  const digestView = new DataView(
    digest.buffer,
    digest.byteOffset,
    digest.byteLength,
  );
  const firstKey = (digestView.getUint32(0, true) | 1) >>> 0;
  const secondKey = (digestView.getUint32(4, true) | 1) >>> 0;
  const padded = new Uint8Array(Math.ceil(message.length / 8) * 8);
  padded.set(message);
  const words = new DataView(padded.buffer);

  let swapSum = 0;
  let lastSwap = 0;
  let mix = 0;
  let mixSum = 0;

  for (let offset = 0; offset < padded.length; offset += 8) {
    const firstWord = words.getUint32(offset, true);
    const secondWord = words.getUint32(offset + 4, true);
    const firstSwap = swapTerm(firstWord, firstKey, SWAP_FIRST_WORD);
    lastSwap = swapTerm(secondWord, secondKey, SWAP_SECOND_WORD);
    swapSum = (swapSum + firstSwap + lastSwap) >>> 0;
    mix = swapAndMultiply(Math.imul(mix + firstWord, firstKey), MIX_FIRST_WORD);
    mixSum = (mixSum + mix) >>> 0;
    mix = swapAndMultiply(
      Math.imul(mix + secondWord, secondKey),
      MIX_SECOND_WORD,
    );
    mixSum = (mixSum + mix) >>> 0;
  }

  const checksum = new Uint8Array(8);
  const checksumView = new DataView(checksum.buffer);
  checksumView.setUint32(0, lastSwap ^ mix, true);
  checksumView.setUint32(4, swapSum ^ mixSum, true);
  return checksum;
}

function toUpperHex(bytes: Uint8Array): string {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

export function generateEdgeSecMsGecV2(nowMs = Date.now()): string {
  const ticks = Math.floor(nowMs / 1000) + 11644473600;
  const rounded = ticks - (ticks % 300);
  const windowsTicks = rounded * 10000000;
  const message = utf8Encode(`${EDGE_COPYRIGHT}${windowsTicks}${TRUSTED_CLIENT_TOKEN}`);
  const digest = sha256Bytes(message);
  return `${toUpperHex(cs64(message, digest))}-${toUpperHex(digest)}`;
}

function randomHex16(): string {
  let out = '';
  for (let i = 0; i < 32; i += 1) {
    out += Math.floor(Math.random() * 16).toString(16);
  }
  return out;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function bytesToBase64(bytes: Uint8Array): string {
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    result +=
      chars[(triplet >> 18) & 0x3f] +
      chars[(triplet >> 12) & 0x3f] +
      (has1 ? chars[(triplet >> 6) & 0x3f] : '=') +
      (has2 ? chars[triplet & 0x3f] : '=');
  }
  return result;
}

function findAsciiSubarray(
  haystack: Uint8Array,
  needleAscii: string,
): number {
  const needle = utf8Encode(needleAscii);
  outer: for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        continue outer;
      }
    }
    return i;
  }
  return -1;
}

function decodeAsciiPrefix(bytes: Uint8Array, maxLen = 512): string {
  const end = Math.min(bytes.length, maxLen);
  let out = '';
  for (let i = 0; i < end; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

export interface DirectEdgeSynthProfile {
  voiceName: string;
  locale: string;
  pitch: string;
  rate: string;
}

const DIRECT_PROFILES: Record<string, DirectEdgeSynthProfile> = {
  'en-IN-HimeshNeural': {
    voiceName: 'hi-IN-MadhurNeural',
    locale: 'hi-IN',
    pitch: '+0Hz',
    rate: '+0%',
  },
};

export function resolveDirectEdgeProfile(
  voiceId: string,
): DirectEdgeSynthProfile {
  return DIRECT_PROFILES[voiceId] || DIRECT_PROFILES['en-IN-HimeshNeural'];
}

/**
 * Synthesizes a single clean sentence directly via free Microsoft Edge Neural TTS
 * over WebSocket and returns base64-encoded MP3 audio (or `null` if offline/blocked).
 */
export async function synthesizeDirectEdgeBase64(
  text: string,
  voiceId: string,
  timeoutMs = 12000,
): Promise<string | null> {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean || typeof WebSocket === 'undefined') {
    return null;
  }
  let spoken = clean;
  if (!/[.!?,;:]$/.test(spoken)) {
    spoken = `${spoken}.`;
  }

  const profile = resolveDirectEdgeProfile(voiceId);
  const connId = randomHex16();
  const reqId = randomHex16();
  const secMsGec = generateEdgeSecMsGecV2();
  const url = `${WSS_URL}?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=2-143.0.3650.96&ConnectionId=${connId}`;

  return new Promise(resolve => {
    let settled = false;
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let ws: WebSocket | null = null;

    const done = (val: string | null) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // Ignore close error
      }
      resolve(val);
    };

    const timer = setTimeout(() => done(null), timeoutMs);

    try {
      const WsCtor = WebSocket as unknown as new (
        u: string,
        p?: string | string[],
        o?: {headers?: Record<string, string>},
      ) => WebSocket;
      ws = new WsCtor(url, undefined, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
          Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        },
      });
      (ws as unknown as {binaryType?: string}).binaryType = 'arraybuffer';
    } catch {
      done(null);
      return;
    }

    ws.onopen = () => {
      if (settled || !ws) {
        return;
      }
      const configMsg =
        'Content-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n' +
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataoptions: {
                  sentenceBoundaryEnabled: 'false',
                  wordBoundaryEnabled: 'false',
                },
                outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
              },
            },
          },
        });
      const ssmlBody = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="${profile.locale}"><voice name="${profile.voiceName}"><prosody pitch="${profile.pitch}" rate="${profile.rate}" volume="+0%">${escapeXml(spoken)}</prosody></voice></speak>`;
      const ssmlMsg = `X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\nPath:ssml\r\n\r\n${ssmlBody}`;

      try {
        ws.send(configMsg);
        ws.send(ssmlMsg);
      } catch {
        done(null);
      }
    };

    ws.onmessage = event => {
      if (settled) {
        return;
      }
      if (typeof event.data === 'string') {
        if (event.data.includes('Path:turn.end')) {
          if (totalBytes <= 0) {
            done(null);
            return;
          }
          const combined = new Uint8Array(totalBytes);
          let pos = 0;
          for (const c of chunks) {
            combined.set(c, pos);
            pos += c.length;
          }
          done(bytesToBase64(combined));
        }
        return;
      }

      if (event.data instanceof ArrayBuffer || ArrayBuffer.isView(event.data)) {
        const buf =
          event.data instanceof ArrayBuffer
            ? new Uint8Array(event.data)
            : new Uint8Array(
                event.data.buffer,
                event.data.byteOffset,
                event.data.byteLength,
              );
        const prefix = decodeAsciiPrefix(buf, 256);
        if (prefix.includes('Path:turn.end')) {
          if (totalBytes <= 0) {
            done(null);
            return;
          }
          const combined = new Uint8Array(totalBytes);
          let pos = 0;
          for (const c of chunks) {
            combined.set(c, pos);
            pos += c.length;
          }
          done(bytesToBase64(combined));
          return;
        }
        const markerIdx = findAsciiSubarray(buf, 'Path:audio\r\n');
        if (markerIdx >= 0) {
          const payload = buf.subarray(markerIdx + 'Path:audio\r\n'.length);
          if (payload.length > 0) {
            chunks.push(payload);
            totalBytes += payload.length;
          }
        }
      }
    };

    ws.onerror = () => done(null);
    ws.onclose = () => {
      if (!settled) {
        if (totalBytes > 500) {
          const combined = new Uint8Array(totalBytes);
          let pos = 0;
          for (const c of chunks) {
            combined.set(c, pos);
            pos += c.length;
          }
          done(bytesToBase64(combined));
        } else {
          done(null);
        }
      }
    };
  });
}
