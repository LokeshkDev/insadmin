import crypto from 'crypto';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { VoiceClip } from '../db/models/VoiceClip';

export const INDIAN_MALE_BASE_VOICE = 'hi-IN-MadhurNeural';
export const DEFAULT_VOICE_ID = 'en-IN-HimeshNeural';

export interface VoiceProfileConfig {
  id: string;
  baseVoice: string;
  displayName: string;
  language: string;
  pitch: string;
  rate: number;
  isDefault?: boolean;
}

export const VOICE_PROFILES: Record<string, VoiceProfileConfig> = {
  'en-IN-HimeshNeural': {
    id: 'en-IN-HimeshNeural',
    baseVoice: INDIAN_MALE_BASE_VOICE,
    displayName: 'Himesh (Indian Male · Free, en-IN)',
    language: 'en-IN',
    pitch: '+0Hz',
    rate: 1.0,
    isDefault: true,
  },
};

export function resolveVoiceProfile(voiceId?: string): VoiceProfileConfig {
  const clean = (voiceId || '').trim();
  if (clean && VOICE_PROFILES[clean]) {
    return VOICE_PROFILES[clean];
  }
  return VOICE_PROFILES[DEFAULT_VOICE_ID];
}

export interface AudioClipManifestEntry {
  text: string;
  hash: string;
  voice: string;
  downloadUrl: string;
}

const SENTENCE_END = /[.!?]/;
const CLOSING_MARK = /["')\]]/;

function splitPlainSentences(text: string): string[] {
  const blocks = (text || '')
    .replace(/\r\n/g, '\n')
    .split(/\n+/)
    .map((b) => b.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);

  if (blocks.length === 0) {
    return [];
  }

  const sentences: string[] = [];

  for (const clean of blocks) {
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
  }

  return sentences;
}

/**
 * Splits scripts using the exact same boundary logic as frontend `parseScriptToChunks`
 * so every `[pause:...]` sub-chunk maps 1-to-1 to a synthesized MP3 clip.
 */
export function splitScriptSentences(rawText: string): string[] {
  const normalized = (rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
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

export function voiceHashForSentence(
  sentenceText: string,
  voiceId?: string
): string {
  const profile = resolveVoiceProfile(voiceId);
  const clean = sentenceText.replace(/\s+/g, ' ').trim();
  return crypto
    .createHash('sha256')
    .update(`${profile.id}::${clean}`)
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
  cleanText: string,
  profile: VoiceProfileConfig
): Promise<Buffer> {
  const spokenText = formatHumanExpressiveSpeech(cleanText);
  const { audioStream } = tts.toStream(escapeXmlForSsml(spokenText), {
    rate: profile.rate,
    pitch: profile.pitch,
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

async function synthesizeWithNarakeetHimesh(
  spokenText: string
): Promise<Buffer | null> {
  const apiKey = (process.env.NARAKEET_API_KEY || '').trim();
  if (!apiKey) {
    return null;
  }
  const resp = await fetch(
    'https://api.narakeet.com/text-to-speech/mp3?voice=himesh&language=en-IN',
    {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        accept: 'application/octet-stream',
        'content-type': 'text/plain; charset=utf-8',
      },
      body: spokenText,
    }
  );
  if (!resp.ok) {
    return null;
  }
  const arr = await resp.arrayBuffer();
  const buf = Buffer.from(arr);
  return buf.length > 0 ? buf : null;
}

export async function synthesizeSentenceMp3(
  sentenceText: string,
  voiceId?: string
): Promise<Buffer> {
  const profile = resolveVoiceProfile(voiceId);
  const clean = sentenceText.replace(/\s+/g, ' ').trim();
  const narakeetBuf = await synthesizeWithNarakeetHimesh(
    formatHumanExpressiveSpeech(clean)
  ).catch(() => null);
  if (narakeetBuf) {
    return narakeetBuf;
  }

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const tts = new MsEdgeTTS({
      connectionTimeoutMs: 12000,
      synthesisTimeoutMs: 25000,
    });
    try {
      await tts.setMetadata(
        profile.baseVoice,
        OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
      );
      return await streamSingleSentence(tts, clean, profile);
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

export interface EnsureVoiceClipsOptions {
  maxWaitMs?: number;
}

const activeWarmups = new Set<string>();

async function synthesizeMissingVoiceClips(
  hashes: string[],
  uniqueSentences: Map<string, string>,
  profile: VoiceProfileConfig,
  existingSet?: Set<string>,
  deadline?: number
): Promise<void> {
  let sharedTts: MsEdgeTTS | null = null;
  try {
    sharedTts = new MsEdgeTTS({
      connectionTimeoutMs: 12000,
      synthesisTimeoutMs: 25000,
    });
    await sharedTts.setMetadata(
      profile.baseVoice,
      OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
    );
  } catch {
    sharedTts = null;
  }

  for (let i = 0; i < hashes.length; i += 1) {
    const hash = hashes[i];
    if (deadline && Date.now() >= deadline) {
      const remaining = hashes.slice(i);
      const warmupKey = `${profile.id}:${remaining.length}`;
      if (remaining.length > 0 && !activeWarmups.has(profile.id)) {
        activeWarmups.add(profile.id);
        void synthesizeMissingVoiceClips(remaining, uniqueSentences, profile)
          .catch(() => undefined)
          .finally(() => {
            activeWarmups.delete(profile.id);
          });
      }
      void warmupKey;
      break;
    }

    const text = uniqueSentences.get(hash);
    if (!text) continue;
    try {
      let mp3: Buffer;
      try {
        if (sharedTts) {
          mp3 = await streamSingleSentence(sharedTts, text, profile);
        } else {
          mp3 = await synthesizeSentenceMp3(text, profile.id);
        }
      } catch {
        mp3 = await synthesizeSentenceMp3(text, profile.id);
      }
      await VoiceClip.updateOne(
        { _id: hash },
        {
          $setOnInsert: {
            _id: hash,
            text,
            voice: profile.id,
            mimeType: 'audio/mpeg',
            data: mp3,
            createdAt: new Date(),
          },
        },
        { upsert: true }
      );
      existingSet?.add(hash);
    } catch (err) {
      console.warn(
        `[voiceSynth] Failed to synthesize "${text.slice(0, 40)}" (${profile.id}):`,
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

export async function ensureVoiceClipsForScripts(
  scripts: string[],
  voiceId?: string,
  options?: EnsureVoiceClipsOptions
): Promise<AudioClipManifestEntry[]> {
  const profile = resolveVoiceProfile(voiceId);
  const uniqueSentences = new Map<string, string>();
  for (const raw of scripts) {
    for (const sentence of splitScriptSentences(raw)) {
      const clean = sentence.replace(/\s+/g, ' ').trim();
      if (!clean) continue;
      const hash = voiceHashForSentence(clean, profile.id);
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
    const deadline =
      typeof options?.maxWaitMs === 'number' && options.maxWaitMs > 0
        ? Date.now() + options.maxWaitMs
        : undefined;
    await synthesizeMissingVoiceClips(
      missing,
      uniqueSentences,
      profile,
      existingSet,
      deadline
    );
  }

  const results: AudioClipManifestEntry[] = [];
  for (const [hash, text] of uniqueSentences.entries()) {
    if (existingSet.has(hash)) {
      results.push({
        text,
        hash,
        downloadUrl: `/api/voice/${hash}.mp3`,
        voice: profile.id,
      });
    }
  }
  return results;
}
