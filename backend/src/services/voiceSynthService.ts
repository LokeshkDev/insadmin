import crypto from 'crypto';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { VoiceClip } from '../db/models/VoiceClip';

export const INDIAN_MALE_VOICE = 'en-IN-PrabhatNeural';

export interface AudioClipManifestEntry {
  text: string;
  hash: string;
  voice: string;
  downloadUrl: string;
}

const SENTENCE_END = /[.!?]/;
const CLOSING_MARK = /["')\]]/;

function splitPlainSentences(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) {
    return [];
  }

  const sentences: string[] = [];
  let start = 0;

  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (!SENTENCE_END.test(char)) {
      continue;
    }

    const previous = clean[i - 1] || '';
    const next = clean[i + 1] || '';
    if (char === '.' && /\d/.test(previous) && /\d/.test(next)) {
      continue;
    }

    let end = i + 1;
    while (end < clean.length && SENTENCE_END.test(clean[end])) {
      end += 1;
    }
    while (end < clean.length && CLOSING_MARK.test(clean[end])) {
      end += 1;
    }

    const after = clean[end] || '';
    if (after && !/\s/.test(after)) {
      i = end - 1;
      continue;
    }

    const sentence = clean.slice(start, end).trim();
    if (sentence) {
      sentences.push(sentence);
    }
    start = end;
    i = end - 1;
  }

  const tail = clean.slice(start).trim();
  if (tail) {
    sentences.push(tail);
  }

  return sentences;
}

/**
 * Splits scripts using the exact same boundary logic as frontend `parseScriptToChunks`
 * so every `[pause:...]` sub-chunk maps 1-to-1 to a synthesized MP3 clip.
 */
export function splitScriptSentences(rawText: string): string[] {
  const normalized = (rawText || '').replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return [];
  }

  const tagRegex =
    /(?:\[|\{\{)\s*pause\s*:\s*((?:\d+(?:\.\d+)?|\.\d+))\s*(ms|s|sec|secs|seconds)?\s*(?:\]|\}\})/gi;
  const result: string[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null = null;

  while ((match = tagRegex.exec(normalized)) !== null) {
    const beforeText = normalized.slice(lastIdx, match.index).trim();
    if (beforeText.length > 0) {
      result.push(...splitPlainSentences(beforeText));
    }
    lastIdx = tagRegex.lastIndex;
  }

  const tail = normalized.slice(lastIdx).trim();
  if (tail.length > 0) {
    result.push(...splitPlainSentences(tail));
  }

  return result;
}

export function voiceHashForSentence(sentenceText: string): string {
  const clean = sentenceText.replace(/\s+/g, ' ').trim();
  return crypto
    .createHash('sha256')
    .update(`${INDIAN_MALE_VOICE}::${clean}`)
    .digest('hex')
    .slice(0, 24);
}

function escapeXmlForSsml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatHumanExpressiveSpeech(cleanText: string): string {
  let spoken = cleanText
    .replace(/^[,;:\s]+/, '')
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/([,;:])([^\s0-9])/g, '$1 $2')
    .replace(/\b(INS\s+Rajali)\s+(the\s+)/gi, '$1, $2')
    .replace(/\s+/g, ' ')
    .trim();

  if (!spoken) {
    return cleanText;
  }

  // Ensure crisp full-stop/exclamation cadence when chunk has no ending punctuation
  if (!/[.!?,;:]$/.test(spoken)) {
    spoken = `${spoken}.`;
  }
  return spoken;
}

async function streamSingleSentence(
  tts: MsEdgeTTS,
  cleanText: string
): Promise<Buffer> {
  const spokenText = formatHumanExpressiveSpeech(cleanText);
  const { audioStream } = tts.toStream(escapeXmlForSsml(spokenText), {
    rate: 0.95,
    pitch: '+0Hz',
  });
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    audioStream.on('data', (chunk: Buffer | Uint8Array) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    audioStream.on('end', () => resolve());
    audioStream.on('error', (err: Error) => reject(err));
  });
  const combined = Buffer.concat(chunks);
  if (combined.length === 0) {
    throw new Error('Synthesized audio buffer was empty');
  }
  return combined;
}

export async function synthesizeSentenceMp3(sentenceText: string): Promise<Buffer> {
  const clean = sentenceText.replace(/\s+/g, ' ').trim();
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const tts = new MsEdgeTTS({
      connectionTimeoutMs: 12000,
      synthesisTimeoutMs: 25000,
    });
    try {
      await tts.setMetadata(
        INDIAN_MALE_VOICE,
        OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
      );
      return await streamSingleSentence(tts, clean);
    } catch (err) {
      lastErr = err;
    } finally {
      try {
        tts.close();
      } catch {
        // Ignore close cleanup errors
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('TTS synthesis failed');
}

export async function ensureVoiceClipsForScripts(
  scripts: string[]
): Promise<AudioClipManifestEntry[]> {
  const uniqueSentences = new Map<string, string>();
  for (const raw of scripts) {
    for (const sentence of splitScriptSentences(raw)) {
      const clean = sentence.replace(/\s+/g, ' ').trim();
      if (!clean) continue;
      const hash = voiceHashForSentence(clean);
      if (!uniqueSentences.has(hash)) {
        uniqueSentences.set(hash, clean);
      }
    }
  }

  if (uniqueSentences.size === 0) {
    return [];
  }

  const allHashes = Array.from(uniqueSentences.keys());
  const existing = await VoiceClip.find({ _id: { $in: allHashes } })
    .select('_id')
    .lean();
  const existingSet = new Set(existing.map((doc) => String(doc._id)));

  const missing = allHashes.filter((h) => !existingSet.has(h));
  if (missing.length > 0) {
    let sharedTts: MsEdgeTTS | null = null;
    try {
      sharedTts = new MsEdgeTTS({
        connectionTimeoutMs: 12000,
        synthesisTimeoutMs: 25000,
      });
      await sharedTts.setMetadata(
        INDIAN_MALE_VOICE,
        OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
      );
    } catch {
      sharedTts = null;
    }

    for (const hash of missing) {
      const text = uniqueSentences.get(hash)!;
      try {
        let mp3: Buffer;
        try {
          if (sharedTts) {
            mp3 = await streamSingleSentence(sharedTts, text);
          } else {
            mp3 = await synthesizeSentenceMp3(text);
          }
        } catch {
          mp3 = await synthesizeSentenceMp3(text);
        }
        await VoiceClip.updateOne(
          { _id: hash },
          {
            $setOnInsert: {
              _id: hash,
              text,
              voice: INDIAN_MALE_VOICE,
              mimeType: 'audio/mpeg',
              data: mp3,
              createdAt: new Date(),
            },
          },
          { upsert: true }
        );
        existingSet.add(hash);
      } catch (err) {
        console.warn(
          `[voiceSynth] Failed to synthesize "${text.slice(0, 40)}":`,
          err instanceof Error ? err.message : err
        );
      }
    }

    if (sharedTts) {
      try {
        sharedTts.close();
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  const results: AudioClipManifestEntry[] = [];
  for (const [hash, text] of uniqueSentences.entries()) {
    if (existingSet.has(hash)) {
      results.push({
        text,
        hash,
        downloadUrl: `/api/voice/${hash}.mp3`,
        voice: INDIAN_MALE_VOICE,
      });
    }
  }
  return results;
}
