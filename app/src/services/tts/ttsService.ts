import {NativeEventEmitter, NativeModules, Platform} from 'react-native';
import RNFS from 'react-native-fs';
import Tts from 'react-native-tts';
import {
  getAllInfoPoints,
  getGuidanceSteps,
  getLocations,
  getSections,
} from '../db/realmQueries';
import {useSettingsStore} from '../../store/settingsStore';
import {useTtsStore} from '../../store/ttsStore';
import {canonicalizeText} from '../../utils/phraseMatch';
import {splitSentences as splitPlainSentences} from '../../utils/sentenceSplitter';
import {synthesizeDirectEdgeBase64} from './edgeDirectSynth';
import {
  APPROVED_VOICE_PROFILE,
  FREE_INDIAN_MALE_VOICES,
  HOMEPAGE_WELCOME_SCRIPT,
  NARRATION_TIMING,
  OFFLINE_AUDIO_PATHS,
  resolvePunctuationPauseMs,
  resolveSelectedIndianVoiceId,
  resolveSelectedIndianVoiceProfile,
} from './narrationConfig';

type TtsEventName =
  | 'tts-start'
  | 'tts-finish'
  | 'tts-cancel'
  | 'tts-error'
  | 'tts-progress';

export interface TtsVoiceInfo {
  id: string;
  name: string;
  language: string;
  quality?: number;
  latency?: number;
  networkConnectionRequired?: boolean;
  notInstalled?: boolean;
}

export interface TtsEngineInfo {
  name: string;
  label: string;
  default?: boolean;
}

interface TtsSubscription {
  remove?: () => void;
}

interface NativeTtsExtended {
  getInitStatus?: () => Promise<string>;
  requestInstallEngine?: () => Promise<string | boolean>;
  requestInstallData?: () => Promise<void>;
  setDefaultEngine?: (engineName: string) => Promise<boolean>;
  setDefaultVoice?: (voiceId: string) => Promise<string | void>;
  setDefaultRate: (rate: number, skipTransform?: boolean) => Promise<void> | void;
  setDefaultPitch: (pitch: number) => Promise<void> | void;
  setDefaultLanguage: (language: string) => Promise<void> | void;
  speak: (text: string, options?: Record<string, unknown>) => Promise<void> | void;
  stop: (onWordBoundary?: boolean) => Promise<boolean> | void;
  pause?: (onWordBoundary?: boolean) => Promise<boolean> | void;
  resume?: () => Promise<boolean> | void;
  voices: () => Promise<TtsVoiceInfo[]>;
  engines?: () => Promise<TtsEngineInfo[]>;
  addEventListener: (
    type: TtsEventName,
    handler: (event: Record<string, unknown>) => void,
  ) => TtsSubscription | void;
  removeEventListener?: (
    type: TtsEventName,
    handler: (event: Record<string, unknown>) => void,
  ) => void;
}

interface SpeechChunk {
  text: string;
  /** Explicit pause duration (ms) requested right after this chunk, or null to use default. */
  explicitPauseMs: number | null;
}

const ttsNative = Tts as unknown as NativeTtsExtended;

const LANGUAGE_LOCALE_MAP: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  ar: 'ar-SA',
  fr: 'fr-FR',
  de: 'de-DE',
  ja: 'ja-JP',
};

const SYSTEM_LOCALE_MAP: Record<string, string> = {
  en: 'en-US',
  hi: 'hi-IN',
  ar: 'ar-SA',
  fr: 'fr-FR',
  de: 'de-DE',
  ja: 'ja-JP',
};

interface OfflineAudioNativeModule {
  playSource: (source: string, rate: number) => Promise<boolean>;
  preloadSource?: (source: string, rate: number) => Promise<boolean>;
  pause: () => Promise<boolean>;
  resume: () => Promise<boolean>;
  stop: () => Promise<boolean>;
  setRate: (rate: number) => Promise<boolean>;
}

const OfflineAudioPlayer = NativeModules.OfflineAudioPlayer as
  | OfflineAudioNativeModule
  | undefined;

const VOICE_CACHE_DIR = `${RNFS.DocumentDirectoryPath}/museum_voice`;
const VOICE_PROFILE_MARKER_PATH = `${VOICE_CACHE_DIR}/voice_profile.txt`;
const CURRENT_VOICE_MARKER = 'en-IN-Neerja-clean-v6';
const serverVoiceSupportCache = new Map<string, Set<string> | null>();

async function serverSupportsVoice(
  baseUrl: string,
  voiceId: string,
): Promise<boolean> {
  if (serverVoiceSupportCache.has(baseUrl)) {
    const cached = serverVoiceSupportCache.get(baseUrl);
    return cached ? cached.has(voiceId) : false;
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const resp = await fetch(`${baseUrl}/api/voice/profiles`, {
      headers: {'ngrok-skip-browser-warning': '1'},
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      serverVoiceSupportCache.set(baseUrl, null);
      return false;
    }
    const json = (await resp.json()) as {profiles?: Array<{id?: string}>};
    const ids = new Set(
      (json.profiles || [])
        .map(p => (typeof p?.id === 'string' ? p.id.trim() : ''))
        .filter(Boolean),
    );
    serverVoiceSupportCache.set(baseUrl, ids);
    return ids.has(voiceId);
  } catch {
    serverVoiceSupportCache.set(baseUrl, null);
    return false;
  }
}

function getVoiceIndexPathForId(voiceId: string): string {
  const safe = voiceId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `${VOICE_CACHE_DIR}/voice_index_${safe || 'en-IN-NeerjaNeural'}.json`;
}

function getActiveNeuralVoiceId(): string {
  return resolveSelectedIndianVoiceId(useSettingsStore.getState().voicePreference);
}

function getActiveVoiceDisplayLabel(
  voiceId: string,
  offlineClipCount = Object.keys(mergedVoiceIndex).length,
): string {
  const opt = FREE_INDIAN_MALE_VOICES.find(v => v.id === voiceId);
  const base = opt ? opt.shortLabel : 'Neerja (en-IN)';
  return offlineClipCount > 0
    ? `${base} (Offline · ${offlineClipCount} clips)`
    : `${base} (Online Neural)`;
}

function normalizeVoiceKey(text: string): string {
  return (text || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function looseVoiceKey(text: string): string {
  return normalizeVoiceKey(text)
    .toLowerCase()
    .replace(/^[,.;:!?\-\s]+|[,.;:!?\-\s]+$/g, '');
}

function simpleTextHash(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  );
}

let mergedVoiceIndex: Record<string, string> = {};
let normalizedVoiceIndex: Record<string, string> = {};
let looseVoiceIndex: Record<string, string> = {};

function rebuildVoiceLookupTables(sourceMap: Record<string, string>): void {
  const nextExact: Record<string, string> = {};
  const nextNorm: Record<string, string> = {};
  const nextLoose: Record<string, string> = {};
  for (const [rawKey, src] of Object.entries(sourceMap)) {
    if (typeof src !== 'string' || src.trim().length === 0) {
      continue;
    }
    const clean = rawKey.replace(/\s+/g, ' ').trim();
    if (!clean) {
      continue;
    }
    nextExact[clean] = src;
    const norm = normalizeVoiceKey(clean);
    if (norm) {
      nextNorm[norm] = src;
    }
    const loose = looseVoiceKey(clean);
    if (loose && !nextLoose[loose]) {
      nextLoose[loose] = src;
    }
  }
  mergedVoiceIndex = nextExact;
  normalizedVoiceIndex = nextNorm;
  looseVoiceIndex = nextLoose;
}

function isEnglishLanguage(language?: string): boolean {
  if (!language) {
    return true;
  }
  return language.trim().toLowerCase().startsWith('en');
}

function shouldUseNeuralIndianVoice(language?: string): boolean {
  if (!OfflineAudioPlayer) {
    return false;
  }
  const pref =
    useSettingsStore.getState().voicePreference || 'neural:en-IN-NeerjaNeural';
  if (pref === 'system_default' || pref.startsWith('voice:')) {
    return false;
  }
  return isEnglishLanguage(language);
}

function stripSpeechListPrefix(text: string): string {
  return (text || '').replace(/^(?:[•▪◦-]|\d+[.)])\s+/, '').trim();
}

function findVoiceClipForText(text: string): string | null {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) {
    return null;
  }
  const stripped = stripSpeechListPrefix(clean);
  for (const candidate of [clean, stripped]) {
    if (!candidate) {
      continue;
    }
    if (mergedVoiceIndex[candidate]) {
      return mergedVoiceIndex[candidate];
    }
    const norm = normalizeVoiceKey(candidate);
    if (norm && normalizedVoiceIndex[norm]) {
      return normalizedVoiceIndex[norm];
    }
    const loose = looseVoiceKey(candidate);
    if (loose && looseVoiceIndex[loose]) {
      return looseVoiceIndex[loose];
    }
  }
  return null;
}

async function fetchAndCacheNeuralClip(
  text: string,
  voiceIdOverride?: string,
): Promise<string | null> {
  const clean = normalizeVoiceKey(text);
  if (!clean) {
    return null;
  }
  const activeVoiceId = voiceIdOverride || getActiveNeuralVoiceId();
  const profileIndexPath = getVoiceIndexPathForId(activeVoiceId);
  const rawServerUrl =
    useSettingsStore.getState().serverUrl || 'https://insadminbak.onrender.com';
  const primaryBase = rawServerUrl.trim().replace(/\/+$/, '');
  const candidateBases = [primaryBase, 'https://insadminbak.onrender.com']
    .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i);

  try {
    await RNFS.mkdir(VOICE_CACHE_DIR);
    const localPath = `${VOICE_CACHE_DIR}/dyn_${activeVoiceId.replace(/[^a-zA-Z0-9_-]/g, '')}_${simpleTextHash(clean)}.mp3`;
    if (await RNFS.exists(localPath)) {
      const existingStat = await RNFS.stat(localPath).catch(() => null);
      if (existingStat && Number(existingStat.size) > 0) {
        rebuildVoiceLookupTables({
          ...mergedVoiceIndex,
          [clean]: localPath,
        });
        return localPath;
      }
    }

    for (const baseUrl of candidateBases) {
      const supported = await serverSupportsVoice(baseUrl, activeVoiceId);
      if (!supported) {
        continue;
      }
      try {
        const remoteUrl = `${baseUrl}/api/voice/speak?text=${encodeURIComponent(clean)}&voice=${encodeURIComponent(activeVoiceId)}`;
        const dl = RNFS.downloadFile({
          fromUrl: remoteUrl,
          toFile: localPath,
          connectionTimeout: 6000,
          readTimeout: 12000,
          headers: {
            'ngrok-skip-browser-warning': '1',
          },
        });
        const res = await dl.promise;
        if (res.statusCode >= 200 && res.statusCode < 300) {
          const stat = await RNFS.stat(localPath).catch(() => null);
          if (stat && Number(stat.size) > 0) {
            const updatedMap = {
              ...mergedVoiceIndex,
              [clean]: localPath,
            };
            rebuildVoiceLookupTables(updatedMap);
            try {
              let persisted: Record<string, string> = {};
              if (await RNFS.exists(profileIndexPath)) {
                const rawIdx = await RNFS.readFile(profileIndexPath, 'utf8');
                persisted = JSON.parse(rawIdx) as Record<string, string>;
              }
              persisted[clean] = localPath;
              await RNFS.writeFile(
                profileIndexPath,
                JSON.stringify(persisted),
                'utf8',
              );
            } catch {
              // Ignore non-fatal cache index write failure
            }
            return localPath;
          }
        }
      } catch {
        // Try next candidate baseUrl
      }
    }

    // Fallback directly to free Microsoft Edge Neural TTS when configured server
    // does not yet expose the active voice profile (e.g. Mike en-US).
    const directB64 = await synthesizeDirectEdgeBase64(clean, activeVoiceId);
    if (directB64) {
      await RNFS.writeFile(localPath, directB64, 'base64');
      const stat = await RNFS.stat(localPath).catch(() => null);
      if (stat && Number(stat.size) > 0) {
        const updatedMap = {
          ...mergedVoiceIndex,
          [clean]: localPath,
        };
        rebuildVoiceLookupTables(updatedMap);
        try {
          let persisted: Record<string, string> = {};
          if (await RNFS.exists(profileIndexPath)) {
            const rawIdx = await RNFS.readFile(profileIndexPath, 'utf8');
            persisted = JSON.parse(rawIdx) as Record<string, string>;
          }
          persisted[clean] = localPath;
          await RNFS.writeFile(
            profileIndexPath,
            JSON.stringify(persisted),
            'utf8',
          );
        } catch {
          // Ignore non-fatal cache index write failure
        }
        return localPath;
      }
    }
  } catch {
    // Offline or storage error — caller decides fallback
  }
  return null;
}

async function ensureFreshVoiceCacheProfile(): Promise<void> {
  try {
    const hasMarker = await RNFS.exists(VOICE_PROFILE_MARKER_PATH).catch(() => false);
    const existing = hasMarker
      ? (await RNFS.readFile(VOICE_PROFILE_MARKER_PATH, 'utf8').catch(() => '')).trim()
      : '';
    if (existing !== CURRENT_VOICE_MARKER) {
      await RNFS.mkdir(VOICE_CACHE_DIR);
      const entries = await RNFS.readDir(VOICE_CACHE_DIR).catch(() => []);
      for (const entry of entries) {
        if (
          entry.isFile() &&
          (entry.name.startsWith('voice_index') || entry.name.startsWith('dyn_'))
        ) {
          await RNFS.unlink(entry.path).catch(() => undefined);
        }
      }
      await RNFS.writeFile(VOICE_PROFILE_MARKER_PATH, CURRENT_VOICE_MARKER, 'utf8');
    }
  } catch {
    // Keep going if cache cleanup fails
  }
}

async function loadVoiceIndexFromDisk(): Promise<void> {
  await ensureFreshVoiceCacheProfile();
  const activeVoiceId = getActiveNeuralVoiceId();
  const profileIndexPath = getVoiceIndexPathForId(activeVoiceId);
  const nextIndex: Record<string, string> = {};
  try {
    const exists = await RNFS.exists(profileIndexPath);
    if (exists) {
      const raw = await RNFS.readFile(profileIndexPath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v !== 'string' || v.trim().length === 0) {
          continue;
        }
        if (v.startsWith('asset://')) {
          continue;
        }
        const fileExists = await RNFS.exists(v).catch(() => false);
        if (fileExists) {
          const stat = await RNFS.stat(v).catch(() => null);
          if (stat && Number(stat.size) > 0) {
            nextIndex[k] = v;
          }
        }
      }
    }
  } catch {
    // Keep bundled seed voice index if synced index is unreadable
  }
  rebuildVoiceLookupTables(nextIndex);
}

let activeVoiceLabel = 'Neerja (Indian Female · en-IN)';
let lastAppliedVoiceKey = '';

let initialized = false;
let nativePaused = false;
let activePlaybackMode: 'offline_mp3' | 'native' | 'welcome_mp3' = 'native';
let finishListeners: Array<() => void> = [];
let offlineAudioSubs: Array<{remove: () => void}> = [];
let eventSubscriptions: Array<{
  type: TtsEventName;
  handler: (event: Record<string, unknown>) => void;
  sub?: TtsSubscription;
}> = [];

// Chunk queue supporting inline [pause:2s] markers + per-sentence pauses
let chunkQueue: SpeechChunk[] = [];
let chunkIndex = 0;
let activeLanguage: string | undefined;
let sentencePauseTimer: ReturnType<typeof setTimeout> | null = null;
let chunkProgressTimer: ReturnType<typeof setInterval> | null = null;
let chunkAccumulatedMs = 0;
let chunkResumeTimestamp = 0;
let chunkEstimatedDurationMs = 0;
let currentActiveChunkText = '';
let playbackGeneration = 0;

function clearPauseTimer() {
  if (sentencePauseTimer) {
    clearTimeout(sentencePauseTimer);
    sentencePauseTimer = null;
  }
}

function stopChunkProgressTimer(resetProgress = false) {
  if (chunkProgressTimer) {
    clearInterval(chunkProgressTimer);
    chunkProgressTimer = null;
  }
  if (chunkResumeTimestamp > 0) {
    chunkAccumulatedMs += Date.now() - chunkResumeTimestamp;
    chunkResumeTimestamp = 0;
  }
  if (resetProgress) {
    chunkAccumulatedMs = 0;
    chunkEstimatedDurationMs = 0;
    currentActiveChunkText = '';
    useTtsStore.getState().setChunkProgress(0);
  }
}

function estimateChunkDurationMs(text: string): number {
  const store = useTtsStore.getState();
  const rateScale = Math.max(0.55, Math.min(1.6, (store.speechRate || 0.45) * 2.0));
  const cleanLen = Math.max(8, text.trim().length);
  return Math.max(950, Math.round((cleanLen * 54) / rateScale));
}

function startChunkProgressTicker(gen: number, durationOverrideMs = 0) {
  if (chunkProgressTimer) {
    clearInterval(chunkProgressTimer);
    chunkProgressTimer = null;
  }
  if (durationOverrideMs > 0) {
    chunkEstimatedDurationMs = durationOverrideMs;
  } else if (chunkEstimatedDurationMs <= 0) {
    chunkEstimatedDurationMs = estimateChunkDurationMs(currentActiveChunkText);
  }
  chunkResumeTimestamp = Date.now();
  chunkProgressTimer = setInterval(() => {
    if (gen !== playbackGeneration) {
      stopChunkProgressTimer(false);
      return;
    }
    const store = useTtsStore.getState();
    if (store.status !== 'playing' || store.isBetweenSentences) {
      return;
    }
    const totalMs =
      store.chunkDurationMs > 0
        ? store.chunkDurationMs
        : chunkEstimatedDurationMs || estimateChunkDurationMs(currentActiveChunkText);
    const elapsed = chunkAccumulatedMs + (chunkResumeTimestamp > 0 ? Date.now() - chunkResumeTimestamp : 0);
    const ratio = totalMs > 0 ? Math.min(1, elapsed / totalMs) : 0;
    store.setChunkProgress(ratio);
  }, 130);
}

/**
 * Parses inline pause directives like `[pause:2s]`, `[pause:1.5]`, `[pause:500ms]`,
 * or `{{pause:3s}}` placed at specific sentences so the reader pauses at that exact
 * spot for the mentioned duration before continuing.
 */
function parseScriptToChunks(rawText: string): SpeechChunk[] {
  const normalized = (rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (!normalized) {
    return [];
  }

  const tagRegex = /(?:\[|\{\{)\s*pause\s*:\s*((?:\d+(?:\.\d+)?|\.\d+))\s*(ms|s|sec|secs|seconds)?\s*(?:\]|\}\})/gi;
  const chunks: SpeechChunk[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null = null;

  while ((match = tagRegex.exec(normalized)) !== null) {
    const beforeText = normalized.slice(lastIdx, match.index).trim();
    const num = parseFloat(match[1]);
    const unit = (match[2] || 's').toLowerCase();
    const pauseMs = Number.isFinite(num)
      ? Math.max(0, Math.round(unit === 'ms' ? num : num * 1000))
      : 1000;

    if (beforeText.length > 0) {
      const subSentences = splitPlainSentences(beforeText);
      subSentences.forEach((s, idx) => {
        const isLastBeforeTag = idx === subSentences.length - 1;
        chunks.push({
          text: s,
          explicitPauseMs: isLastBeforeTag ? pauseMs : null,
        });
      });
    } else if (chunks.length > 0) {
      // Consecutive pause tags combine onto the previous chunk
      const prev = chunks[chunks.length - 1];
      prev.explicitPauseMs = (prev.explicitPauseMs ?? 0) + pauseMs;
    }

    lastIdx = tagRegex.lastIndex;
  }

  const tail = normalized.slice(lastIdx).trim();
  if (tail.length > 0) {
    const tailSentences = splitPlainSentences(tail);
    tailSentences.forEach(s => {
      chunks.push({text: s, explicitPauseMs: null});
    });
  }

  return chunks;
}

function resolveLocale(language?: string): string {
  const pref =
    useSettingsStore.getState().voicePreference || 'neural:en-IN-NeerjaNeural';
  const profileLang =
    pref === 'system_default'
      ? 'en-US'
      : resolveSelectedIndianVoiceProfile(pref).language;
  const map =
    pref === 'system_default'
      ? SYSTEM_LOCALE_MAP
      : {...LANGUAGE_LOCALE_MAP, en: profileLang};
  if (!language) {
    return profileLang;
  }
  const normalized = language.trim();
  if (map[normalized]) {
    return map[normalized];
  }
  const base = normalized.split(/[-_]/)[0]?.toLowerCase();
  if (base && map[base]) {
    return map[base];
  }
  return normalized;
}

function scoreVoiceForProfile(
  voice: TtsVoiceInfo,
  targetLocale = 'en-US',
  preferFemale = true,
): number {
  const idLower = (voice.id || '').toLowerCase();
  const nameLower = (voice.name || '').toLowerCase();
  const langLower = (voice.language || '').toLowerCase().replace('_', '-');
  const desiredLower = targetLocale.toLowerCase().replace('_', '-');
  let score = 0;

  if (langLower === desiredLower) {
    score += 200;
  } else if (langLower.startsWith('en-')) {
    score += 10;
  }

  const isFemale =
    idLower.includes('female') ||
    nameLower.includes('female') ||
    idLower.includes('sfg') ||
    idLower.includes('tpf') ||
    idLower.includes('tpc') ||
    idLower.includes('iob') ||
    idLower.includes('iog') ||
    idLower.includes('enc') ||
    idLower.includes('neerja') ||
    idLower.includes('lekha') ||
    idLower.includes('samantha') ||
    idLower.includes('karen') ||
    idLower.includes('victoria') ||
    idLower.includes('ava') ||
    idLower.includes('jenny') ||
    idLower.includes('aria');

  if (preferFemale) {
    if (isFemale) {
      score += 80;
    } else if (idLower.includes('male') || nameLower.includes('male')) {
      score -= 40;
    }
  } else if (isFemale) {
    score -= 80;
  } else if (desiredLower === 'en-us') {
    if (
      idLower.includes('andrew') ||
      idLower.includes('guy') ||
      idLower.includes('mike') ||
      idLower.includes('eric') ||
      idLower.includes('christopher') ||
      idLower.includes('brian') ||
      idLower.includes('roger') ||
      idLower.includes('steffan') ||
      idLower.includes('iom') ||
      idLower.includes('iol') ||
      idLower.includes('tpd') ||
      idLower.includes('iem')
    ) {
      score += 60;
    }
  }

  if (
    !isFemale &&
    (idLower.includes('male') ||
      nameLower.includes('male') ||
      idLower.includes('ene') ||
      idLower.includes('ena') ||
      idLower.includes('enb'))
  ) {
    score += 45;
  }

  if (!voice.networkConnectionRequired) {
    score += 12;
  }
  if (typeof voice.quality === 'number') {
    score += Math.min(10, voice.quality / 100);
  }
  return score;
}

async function applyPreferredVoice(language?: string): Promise<string> {
  const pref =
    useSettingsStore.getState().voicePreference || 'neural:en-IN-NeerjaNeural';
  const selectedProfile = resolveSelectedIndianVoiceProfile(pref);
  const profilePitch = pref === 'system_default' ? 1.0 : selectedProfile.nativePitch;
  const targetLocale = resolveLocale(language);
  const desiredLower = targetLocale.toLowerCase().replace('_', '-');

  try {
    await ttsNative.setDefaultLanguage(targetLocale);
  } catch {
    // Fallback if locale isn't installed on OEM engine
    try {
      await ttsNative.setDefaultLanguage('en-US');
    } catch {
      // Ignore
    }
  }

  try {
    const allVoices = await ttsNative.voices();
    const installed = allVoices.filter(v => !v.notInstalled);

    if (pref.startsWith('voice:')) {
      const explicitId = pref.slice(6);
      const exact = installed.find(v => v.id === explicitId);
      if (exact && typeof ttsNative.setDefaultVoice === 'function') {
        await ttsNative.setDefaultVoice(exact.id);
        await ttsNative.setDefaultPitch(1.03);
        lastAppliedVoiceKey = `${pref}::${targetLocale}`;
        activeVoiceLabel = `${exact.name || exact.id} (${exact.language})`;
        return activeVoiceLabel;
      }
    }

    if (pref !== 'system_default') {
      const exactLocaleVoices = installed.filter(
        v => (v.language || '').toLowerCase().replace('_', '-') === desiredLower,
      );
      const targetPrefix = targetLocale.toLowerCase().split(/[-_]/)[0];
      const candidates =
        exactLocaleVoices.length > 0
          ? exactLocaleVoices
          : installed.filter(v => {
              const l = (v.language || '').toLowerCase();
              return targetPrefix === 'en'
                ? l.startsWith('en')
                : l.startsWith(targetPrefix);
            });
      const preferFemaleVoice = selectedProfile.id === 'en-IN-NeerjaNeural';
      const ranked = [...candidates].sort(
        (a, b) =>
          scoreVoiceForProfile(b, targetLocale, preferFemaleVoice) -
          scoreVoiceForProfile(a, targetLocale, preferFemaleVoice),
      );
      const best = ranked[0];
      if (best && typeof ttsNative.setDefaultVoice === 'function') {
        await ttsNative.setDefaultVoice(best.id);
      }
      await ttsNative.setDefaultPitch(profilePitch);
      lastAppliedVoiceKey = `${pref}::${targetLocale}`;

      if (shouldUseNeuralIndianVoice(language)) {
        activeVoiceLabel = getActiveVoiceDisplayLabel(selectedProfile.id);
        return activeVoiceLabel;
      }

      if (best) {
        activeVoiceLabel = `${selectedProfile.shortLabel} · ${best.name || best.language}`;
        return activeVoiceLabel;
      }
    }

    await ttsNative.setDefaultPitch(1.0);
    lastAppliedVoiceKey = `${pref}::${targetLocale}`;
    activeVoiceLabel = `System (${targetLocale})`;
  } catch {
    await Promise.resolve(ttsNative.setDefaultPitch(profilePitch)).catch(
      () => undefined,
    );
    lastAppliedVoiceKey = `${pref}::${targetLocale}`;
    if (shouldUseNeuralIndianVoice(language)) {
      activeVoiceLabel = getActiveVoiceDisplayLabel(selectedProfile.id);
    } else if (pref !== 'system_default') {
      activeVoiceLabel = `${selectedProfile.shortLabel} (Device TTS)`;
    } else {
      activeVoiceLabel = `Default (${targetLocale})`;
    }
  }
  return activeVoiceLabel;
}

function speakWithNativeFallback(chunkText: string) {
  const spokenText = stripSpeechListPrefix(chunkText) || chunkText.trim();
  if (!spokenText) {
    if (useTtsStore.getState().status === 'playing') {
      handleTtsFinish(true);
    }
    return;
  }
  activePlaybackMode = 'native';
  startChunkProgressTicker(playbackGeneration, chunkEstimatedDurationMs);
  try {
    ttsNative.speak(spokenText);
  } catch {
    useTtsStore.getState().setStatus('stopped');
  }
}

function preloadNextOfflineClip(speedRate: number) {
  if (!OfflineAudioPlayer?.preloadSource) {
    return;
  }
  const nextChunk = chunkQueue[chunkIndex + 1];
  if (!nextChunk) {
    return;
  }
  const nextClip = findVoiceClipForText(nextChunk.text);
  if (nextClip) {
    OfflineAudioPlayer.preloadSource(nextClip, speedRate).catch(() => undefined);
  }
}

function playOfflineClipOrFallback(
  clipSource: string,
  chunkText: string,
  generation: number,
  speedRate: number,
) {
  if (!OfflineAudioPlayer) {
    speakWithNativeFallback(chunkText);
    return;
  }
  activePlaybackMode = 'offline_mp3';
  OfflineAudioPlayer.playSource(clipSource, speedRate).catch(() => {
    if (
      generation !== playbackGeneration ||
      useTtsStore.getState().status !== 'playing'
    ) {
      return;
    }
    speakWithNativeFallback(chunkText);
  });
}

function speakCurrentChunk(generation: number) {
  if (generation !== playbackGeneration) {
    return;
  }
  const chunk = chunkQueue[chunkIndex];
  if (!chunk) {
    return;
  }

  nativePaused = false;
  stopChunkProgressTimer(true);
  currentActiveChunkText = chunk.text;
  chunkEstimatedDurationMs = estimateChunkDurationMs(chunk.text);
  const store = useTtsStore.getState();
  store.setCurrentText(chunk.text);
  store.setCurrentChunkText(chunk.text);
  store.setChunkDurationMs(0);
  store.setChunkProgress(0);
  store.setStatus('playing');
  store.setSentenceProgress(chunkIndex + 1, chunkQueue.length, false, 0);

  if (shouldUseNeuralIndianVoice(activeLanguage)) {
    const speedRate = Math.max(
      0.6,
      Math.min(1.6, (store.speechRate || 0.45) * 2.0),
    );
    const clipSource = findVoiceClipForText(chunk.text);
    if (clipSource && OfflineAudioPlayer) {
      store.setAudioUnavailableReason(null);
      playOfflineClipOrFallback(clipSource, chunk.text, generation, speedRate);
      preloadNextOfflineClip(speedRate);
      return;
    }

    activePlaybackMode = 'offline_mp3';
    fetchAndCacheNeuralClip(chunk.text)
      .then(fetchedSource => {
        if (
          generation !== playbackGeneration ||
          useTtsStore.getState().status !== 'playing'
        ) {
          return;
        }
        if (fetchedSource) {
          store.setAudioUnavailableReason(null);
          playOfflineClipOrFallback(
            fetchedSource,
            chunk.text,
            generation,
            speedRate,
          );
          const nextChunk = chunkQueue[chunkIndex + 1];
          if (nextChunk && !findVoiceClipForText(nextChunk.text)) {
            fetchAndCacheNeuralClip(nextChunk.text).catch(() => null);
          }
          preloadNextOfflineClip(speedRate);
        } else {
          speakWithNativeFallback(chunk.text);
        }
      })
      .catch(() => {
        if (
          generation === playbackGeneration &&
          useTtsStore.getState().status === 'playing'
        ) {
          speakWithNativeFallback(chunk.text);
        }
      });
    return;
  }

  speakWithNativeFallback(chunk.text);
}

const handleNativeTtsStart = () => {
  if (activePlaybackMode !== 'native') {
    return;
  }
  nativePaused = false;
  useTtsStore.getState().setStatus('playing');
};

const handleOfflineAudioStart = (event?: Record<string, unknown>) => {
  if (activePlaybackMode === 'welcome_mp3') {
    useTtsStore.getState().setWelcomeStatus('playing', null);
    return;
  }
  if (activePlaybackMode !== 'offline_mp3') {
    return;
  }
  nativePaused = false;
  const durationMs =
    typeof event?.durationMs === 'number' && event.durationMs > 0
      ? event.durationMs
      : 0;
  const store = useTtsStore.getState();
  if (durationMs > 0 && store.chunkDurationMs <= 0) {
    store.setChunkDurationMs(durationMs);
    chunkEstimatedDurationMs = durationMs;
  }
  store.setStatus('playing');
};

const handleOfflineAudioProgress = (event?: Record<string, unknown>) => {
  if (activePlaybackMode !== 'offline_mp3') {
    return;
  }
  const progress = typeof event?.progress === 'number' ? event.progress : -1;
  if (progress >= 0) {
    useTtsStore.getState().setChunkProgress(progress);
  }
};

const handleTtsFinish = (skipInterSentencePause = false) => {
  nativePaused = false;
  stopChunkProgressTimer(true);
  const store = useTtsStore.getState();
  const gen = playbackGeneration;

  if (store.status === 'stopped' || store.status === 'paused') {
    return;
  }

  const currentChunk = chunkQueue[chunkIndex];
  const hasNext = chunkIndex + 1 < chunkQueue.length;
  const configuredFullStop = useSettingsStore.getState().sentencePauseMs;
  const effectiveFullStopMs =
    typeof configuredFullStop === 'number' && configuredFullStop >= 0
      ? configuredFullStop
      : NARRATION_TIMING.fullStopPauseMs;
  const defaultPauseMs = currentChunk
    ? resolvePunctuationPauseMs(currentChunk.text, effectiveFullStopMs)
    : effectiveFullStopMs;
  const pauseMs = skipInterSentencePause
    ? 0
    : currentChunk?.explicitPauseMs !== null &&
        currentChunk?.explicitPauseMs !== undefined
      ? currentChunk.explicitPauseMs
      : hasNext
        ? defaultPauseMs
        : 0;

  if (hasNext) {
    const nextIdx = chunkIndex + 1;
    if (pauseMs > 0) {
      store.setSentenceProgress(chunkIndex + 1, chunkQueue.length, true, pauseMs);
      clearPauseTimer();
      sentencePauseTimer = setTimeout(() => {
        sentencePauseTimer = null;
        if (gen !== playbackGeneration) {
          return;
        }
        if (useTtsStore.getState().status !== 'playing') {
          return;
        }
        chunkIndex = nextIdx;
        speakCurrentChunk(gen);
      }, pauseMs);
    } else {
      chunkIndex = nextIdx;
      speakCurrentChunk(gen);
    }
    return;
  }

  // Final chunk completed (respect trailing explicit pause if any before firing finish)
  const finishNow = () => {
    if (gen !== playbackGeneration) {
      return;
    }
    store.setStatus('idle');
    store.setCurrentChunkText('');
    store.setChunkDurationMs(0);
    store.setSentenceProgress(chunkQueue.length, chunkQueue.length, false, 0);
    for (const listener of [...finishListeners]) {
      try {
        listener();
      } catch {
        // Ignore individual subscriber callback errors
      }
    }
  };

  if (pauseMs > 0) {
    store.setSentenceProgress(chunkQueue.length, chunkQueue.length, true, pauseMs);
    clearPauseTimer();
    sentencePauseTimer = setTimeout(() => {
      sentencePauseTimer = null;
      finishNow();
    }, pauseMs);
  } else {
    finishNow();
  }
};

const handleNativeTtsFinish = () => {
  if (activePlaybackMode !== 'native') {
    return;
  }
  handleTtsFinish();
};

const handleOfflineAudioFinish = () => {
  if (activePlaybackMode === 'welcome_mp3') {
    activePlaybackMode = 'offline_mp3';
    useTtsStore.getState().setWelcomeStatus('idle');
    return;
  }
  if (activePlaybackMode !== 'offline_mp3') {
    return;
  }
  handleTtsFinish();
};

const handleTtsCancel = () => {
  if (activePlaybackMode === 'native') {
    nativePaused = false;
  }
};

const handleTtsError = () => {
  if (activePlaybackMode !== 'native') {
    return;
  }
  clearPauseTimer();
  nativePaused = false;
  useTtsStore.getState().setStatus('stopped');
  useTtsStore.getState().setCurrentChunkText('');
  useTtsStore.getState().setSentenceProgress(0, 0, false, 0);
};

const handleOfflineAudioError = () => {
  if (activePlaybackMode === 'welcome_mp3') {
    activePlaybackMode = 'offline_mp3';
    useTtsStore
      .getState()
      .setWelcomeStatus(
        'unavailable',
        `Welcome audio (${APPROVED_VOICE_PROFILE.voiceId}) unavailable on device.`,
      );
    return;
  }
  if (activePlaybackMode !== 'offline_mp3') {
    return;
  }
  const store = useTtsStore.getState();
  const chunk = chunkQueue[chunkIndex];
  if (store.status === 'playing' && chunk) {
    speakWithNativeFallback(chunk.text);
    return;
  }
  clearPauseTimer();
  nativePaused = false;
  store.setStatus('stopped');
  store.setCurrentChunkText('');
  store.setSentenceProgress(0, 0, false, 0);
};

const handleTtsProgress = (event: Record<string, unknown>) => {
  if (activePlaybackMode !== 'native') {
    return;
  }
  const store = useTtsStore.getState();
  if (store.status !== 'playing') {
    store.setStatus('playing');
  }
  const charPos =
    typeof event?.end === 'number'
      ? event.end
      : typeof event?.location === 'number'
        ? event.location
        : -1;
  if (charPos >= 0 && currentActiveChunkText.length > 0) {
    const ratio = Math.min(1, charPos / currentActiveChunkText.length);
    if (ratio > store.chunkProgress) {
      store.setChunkProgress(ratio);
      if (chunkEstimatedDurationMs > 0) {
        chunkAccumulatedMs = Math.round(ratio * chunkEstimatedDurationMs);
        chunkResumeTimestamp = Date.now();
      }
    }
  }
};

function registerListener(
  type: TtsEventName,
  handler: (event: Record<string, unknown>) => void,
): void {
  const maybeSub = ttsNative.addEventListener(type, handler);
  eventSubscriptions.push({
    type,
    handler,
    sub: maybeSub && typeof maybeSub === 'object' ? maybeSub : undefined,
  });
}

function attachPlaybackListeners(): void {
  if (eventSubscriptions.length === 0) {
    registerListener('tts-start', handleNativeTtsStart);
    registerListener('tts-finish', handleNativeTtsFinish);
    registerListener('tts-cancel', handleTtsCancel);
    registerListener('tts-error', handleTtsError);
    registerListener('tts-progress', handleTtsProgress);
  }
  if (
    offlineAudioSubs.length === 0 &&
    OfflineAudioPlayer &&
    NativeModules.OfflineAudioPlayer
  ) {
    const emitter = new NativeEventEmitter(NativeModules.OfflineAudioPlayer);
    offlineAudioSubs = [
      emitter.addListener('offline-audio-start', handleOfflineAudioStart),
      emitter.addListener('offline-audio-progress', handleOfflineAudioProgress),
      emitter.addListener('offline-audio-finish', handleOfflineAudioFinish),
      emitter.addListener('offline-audio-error', handleOfflineAudioError),
    ];
  }
}

export const ttsService = {
  async reloadVoiceIndex(): Promise<void> {
    await loadVoiceIndexFromDisk();
    await applyPreferredVoice(activeLanguage || 'en').catch(() => undefined);
  },

  async init(): Promise<void> {
    if (initialized) {
      const currentPref =
        useSettingsStore.getState().voicePreference || 'neural:en-IN-NeerjaNeural';
      const targetKey = `${currentPref}::${resolveLocale('en')}`;
      if (lastAppliedVoiceKey !== targetKey) {
        await loadVoiceIndexFromDisk();
        await applyPreferredVoice('en');
      }
      attachPlaybackListeners();
      return;
    }

    await loadVoiceIndexFromDisk();

    try {
      if (typeof ttsNative.getInitStatus === 'function') {
        await ttsNative.getInitStatus();
      }
    } catch {
      try {
        await ttsNative.requestInstallData?.();
      } catch {
        // Offline voice installation prompt not available on this device
      }
    }

    try {
      const persistedRate = useSettingsStore.getState().speechRate;
      const effectiveRate =
        typeof persistedRate === 'number' && Number.isFinite(persistedRate)
          ? persistedRate
          : useTtsStore.getState().speechRate || 0.45;
      useTtsStore.getState().setSpeechRate(effectiveRate);
      await ttsNative.setDefaultRate(effectiveRate);
      const initialProfile = resolveSelectedIndianVoiceProfile(
        useSettingsStore.getState().voicePreference,
      );
      await ttsNative.setDefaultPitch(initialProfile.nativePitch);
      await applyPreferredVoice('en');
    } catch {
      // Continue gracefully if voice defaults cannot be queried
    }

    this.removeListeners();
    attachPlaybackListeners();

    initialized = true;
  },

  getSentenceChunkIndex(scriptText: string, targetSentenceText: string, fallbackIndex = 0): number {
    const chunks = parseScriptToChunks(scriptText);
    if (chunks.length === 0) {
      return 0;
    }
    const cleanTarget = normalizeVoiceKey(targetSentenceText).toLowerCase();
    const canonicalTarget = canonicalizeText(targetSentenceText);
    if (cleanTarget || canonicalTarget) {
      const exactIdx = chunks.findIndex(c => {
        const cleanChunk = normalizeVoiceKey(c.text).toLowerCase();
        if (cleanTarget && cleanChunk === cleanTarget) {
          return true;
        }
        return (
          canonicalTarget.length > 0 &&
          canonicalizeText(c.text) === canonicalTarget
        );
      });
      if (exactIdx >= 0) {
        return exactIdx;
      }
      const fuzzyIdx = chunks.findIndex(c => {
        const normChunk = normalizeVoiceKey(c.text).toLowerCase();
        if (
          cleanTarget &&
          (normChunk.includes(cleanTarget) || cleanTarget.includes(normChunk))
        ) {
          return true;
        }
        const canChunk = canonicalizeText(c.text);
        return (
          canonicalTarget.length >= 4 &&
          canChunk.length >= 4 &&
          (canChunk.includes(canonicalTarget) || canonicalTarget.includes(canChunk))
        );
      });
      if (fuzzyIdx >= 0) {
        return fuzzyIdx;
      }

      // Word-token overlap alignment when ttsText has pronunciation tweaks vs body text
      const targetTokens = canonicalTarget.split(' ').filter(t => t.length > 1);
      if (targetTokens.length > 0) {
        const targetSet = new Set(targetTokens);
        const safeFallback = Math.max(0, Math.min(chunks.length - 1, fallbackIndex));
        let bestIdx = -1;
        let bestScore = 0;
        let bestDist = Infinity;

        for (let i = 0; i < chunks.length; i += 1) {
          const canChunk = canonicalizeText(chunks[i].text);
          if (!canChunk) {
            continue;
          }
          const chunkTokens = canChunk.split(' ').filter(t => t.length > 1);
          if (chunkTokens.length === 0) {
            continue;
          }
          let shared = 0;
          for (const tok of chunkTokens) {
            if (targetSet.has(tok)) {
              shared += 1;
            }
          }
          const score = shared / Math.max(targetTokens.length, chunkTokens.length);
          const dist = Math.abs(i - safeFallback);
          if (score > bestScore || (score === bestScore && dist < bestDist)) {
            bestScore = score;
            bestDist = dist;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0 && bestScore >= 0.35) {
          return bestIdx;
        }
      }
    }
    return Math.max(0, Math.min(chunks.length - 1, fallbackIndex));
  },

  speak(text: string, language?: string, startChunkIndex = 0): void {
    const chunks = parseScriptToChunks(text);
    if (chunks.length === 0) {
      return;
    }

    // Never overlap homepage welcome voice-over with section narration
    useTtsStore.getState().setWelcomeStatus('idle');
    attachPlaybackListeners();
    if (!initialized) {
      loadVoiceIndexFromDisk().catch(() => undefined);
    }

    playbackGeneration += 1;
    const gen = playbackGeneration;
    clearPauseTimer();
    nativePaused = false;
    chunkQueue = chunks;
    chunkIndex = Math.max(0, Math.min(chunks.length - 1, Math.floor(startChunkIndex)));
    activeLanguage = language;

    OfflineAudioPlayer?.stop().catch(() => undefined);
    try {
      ttsNative.stop();
    } catch {
      // Ignore stop error before speaking
    }

    const activePref =
      useSettingsStore.getState().voicePreference || 'neural:en-IN-NeerjaNeural';
    const targetLocale = resolveLocale(language || 'en');
    const expectedVoiceKey = `${activePref}::${targetLocale}`;

    if (!initialized || lastAppliedVoiceKey !== expectedVoiceKey) {
      (async () => {
        if (!initialized) {
          await loadVoiceIndexFromDisk();
        }
        await applyPreferredVoice(language || 'en');
      })()
        .catch(() => undefined)
        .finally(() => {
          if (gen === playbackGeneration) {
            speakCurrentChunk(gen);
          }
        });
      return;
    }

    speakCurrentChunk(gen);
  },

  pause(): void {
    const store = useTtsStore.getState();
    if (store.status !== 'playing') {
      return;
    }
    const wasBetween = store.isBetweenSentences;
    clearPauseTimer();
    stopChunkProgressTimer(false);
    if (wasBetween && chunkIndex + 1 < chunkQueue.length) {
      chunkIndex += 1;
    }

    if (activePlaybackMode === 'offline_mp3' && OfflineAudioPlayer) {
      if (!wasBetween) {
        OfflineAudioPlayer.pause().catch(() => undefined);
        nativePaused = true;
      } else {
        OfflineAudioPlayer.stop().catch(() => undefined);
        nativePaused = false;
      }
      store.setStatus('paused');
      store.setSentenceProgress(chunkIndex + 1, chunkQueue.length, false, 0);
      return;
    }

    try {
      if (
        !wasBetween &&
        Platform.OS === 'ios' &&
        typeof ttsNative.pause === 'function'
      ) {
        ttsNative.pause();
        nativePaused = true;
      } else {
        ttsNative.stop();
        nativePaused = false;
      }
    } catch {
      try {
        ttsNative.stop();
      } catch {
        // Ignore fallback stop failure
      }
      nativePaused = false;
    }
    store.setStatus('paused');
    store.setSentenceProgress(chunkIndex + 1, chunkQueue.length, false, 0);
  },

  resume(): void {
    attachPlaybackListeners();
    const store = useTtsStore.getState();
    if (activePlaybackMode === 'offline_mp3' && nativePaused && OfflineAudioPlayer) {
      nativePaused = false;
      OfflineAudioPlayer.resume()
        .then(resumed => {
          if (resumed) {
            useTtsStore.getState().setStatus('playing');
          } else if (chunkQueue.length > 0 && chunkIndex < chunkQueue.length) {
            playbackGeneration += 1;
            speakCurrentChunk(playbackGeneration);
          }
        })
        .catch(() => {
          if (chunkQueue.length > 0 && chunkIndex < chunkQueue.length) {
            playbackGeneration += 1;
            speakCurrentChunk(playbackGeneration);
          }
        });
      store.setStatus('playing');
      return;
    }
    if (
      nativePaused &&
      Platform.OS === 'ios' &&
      typeof ttsNative.resume === 'function'
    ) {
      try {
        ttsNative.resume();
        nativePaused = false;
        store.setStatus('playing');
        startChunkProgressTicker(playbackGeneration);
        return;
      } catch {
        nativePaused = false;
      }
    }
    if (chunkQueue.length > 0 && chunkIndex < chunkQueue.length) {
      playbackGeneration += 1;
      if (activeLanguage) {
        try {
          ttsNative.setDefaultLanguage(resolveLocale(activeLanguage));
        } catch {
          // Keep current language
        }
      }
      speakCurrentChunk(playbackGeneration);
      return;
    }
    if (store.currentText.trim().length > 0) {
      this.speak(store.currentText, activeLanguage);
    }
  },

  stop(): void {
    playbackGeneration += 1;
    clearPauseTimer();
    stopChunkProgressTimer(true);
    nativePaused = false;
    chunkQueue = [];
    chunkIndex = 0;
    OfflineAudioPlayer?.stop().catch(() => undefined);
    try {
      ttsNative.stop();
    } catch {
      // Ignore native stop error
    }
    const store = useTtsStore.getState();
    store.setStatus('stopped');
    store.setCurrentText('');
    store.setCurrentChunkText('');
    store.setChunkDurationMs(0);
    store.setSentenceProgress(0, 0, false, 0);
  },

  setRate(rate: number): void {
    const clamped = Math.max(0.25, Math.min(1.0, rate));
    try {
      ttsNative.setDefaultRate(clamped);
    } catch {
      // Ignore if engine not ready
    }
    const store = useTtsStore.getState();
    if (
      activePlaybackMode === 'offline_mp3' &&
      OfflineAudioPlayer &&
      store.status === 'playing'
    ) {
      OfflineAudioPlayer.setRate(clamped * 2.0).catch(() => undefined);
    }
    store.setSpeechRate(clamped);
    useSettingsStore.getState().setSpeechRate(clamped);
  },

  async applyVoiceSettings(language?: string): Promise<string> {
    await loadVoiceIndexFromDisk();
    return applyPreferredVoice(language);
  },

  async getOfflineVoicePackCount(voiceId: string): Promise<number> {
    try {
      const idxPath = getVoiceIndexPathForId(voiceId);
      if (!(await RNFS.exists(idxPath))) {
        return 0;
      }
      const raw = await RNFS.readFile(idxPath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return Object.keys(parsed || {}).length;
    } catch {
      return 0;
    }
  },

  async downloadIndianVoicePack(
    voiceId: string,
    serverUrl: string,
    onProgress?: (pct: number) => void,
  ): Promise<{success: boolean; clipCount: number; error?: string}> {
    try {
      const cleanBase = (serverUrl || 'https://insadminbak.onrender.com')
        .trim()
        .replace(/\/+$/, '')
        .replace(/\/admin(\/(login|dashboard))?$/i, '')
        .replace(/\/api$/i, '');
      const baseUrl = cleanBase || 'https://insadminbak.onrender.com';

      onProgress?.(5);
      let clips: Array<{text?: string; hash?: string; downloadUrl?: string}> = [];
      let serverHasVoice = false;

      if (await serverSupportsVoice(baseUrl, voiceId)) {
        const packResp = await fetch(
          `${baseUrl}/api/voice/pack?voice=${encodeURIComponent(voiceId)}`,
          {headers: {'ngrok-skip-browser-warning': '1'}},
        );
        if (packResp.ok) {
          const data = (await packResp.json()) as {
            voice?: string;
            clips?: Array<{text?: string; hash?: string; downloadUrl?: string}>;
          };
          if (!data.voice || data.voice === voiceId) {
            clips = Array.isArray(data.clips) ? data.clips : [];
            serverHasVoice = clips.length > 0;
          }
        }
      }

      if (!serverHasVoice) {
        // Configured server does not advertise this voice yet: build offline pack
        // directly from free Microsoft Edge Neural TTS for local Realm scripts.
        const uniqueSentences = new Set<string>([
          HOMEPAGE_WELCOME_SCRIPT,
        ]);
        try {
          const allLocs = getLocations();
          const accordionSectionIds = new Set<string>();
          for (const loc of allLocs) {
            for (const sec of getSections(loc._id)) {
              if (sec.layoutType === 'accordion') {
                accordionSectionIds.add(sec._id);
              }
            }
            if (loc.shortIntro) {
              for (const c of parseScriptToChunks(loc.shortIntro)) {
                uniqueSentences.add(c.text);
              }
            }
          }
          for (const ip of getAllInfoPoints()) {
            if (accordionSectionIds.has(ip.sectionId)) {
              continue;
            }
            const script = (ip.ttsText || ip.body || '').trim();
            if (script) {
              for (const c of parseScriptToChunks(script)) {
                uniqueSentences.add(c.text);
              }
            }
          }
          for (const loc of allLocs) {
            for (const g of getGuidanceSteps(loc._id)) {
              if (g.narrationText) {
                for (const c of parseScriptToChunks(g.narrationText)) {
                  uniqueSentences.add(c.text);
                }
              }
            }
          }
        } catch {
          // Realm may not be ready; sample phrases still cache cleanly
        }

        const sentenceList = Array.from(uniqueSentences).filter(Boolean);
        let ready = 0;
        for (let i = 0; i < sentenceList.length; i += 1) {
          const cached = await fetchAndCacheNeuralClip(sentenceList[i], voiceId);
          if (cached) {
            ready += 1;
          }
          onProgress?.(
            Math.min(100, 10 + Math.round(((i + 1) / Math.max(1, sentenceList.length)) * 90)),
          );
        }
        await loadVoiceIndexFromDisk();
        if (ready === 0) {
          return {
            success: false,
            clipCount: 0,
            error: `Could not synthesize ${voiceId} clips online. Check tablet internet access.`,
          };
        }
        return {success: true, clipCount: ready};
      }

      await RNFS.mkdir(VOICE_CACHE_DIR);
      const idxPath = getVoiceIndexPathForId(voiceId);
      let persisted: Record<string, string> = {};
      try {
        if (await RNFS.exists(idxPath)) {
          persisted = JSON.parse(await RNFS.readFile(idxPath, 'utf8')) as Record<string, string>;
        }
      } catch {
        persisted = {};
      }

      let ready = 0;
      for (let i = 0; i < clips.length; i += 1) {
        const clip = clips[i];
        const cleanText = (clip.text || '').replace(/\s+/g, ' ').trim();
        const safeHash = (clip.hash || '').replace(/[^a-zA-Z0-9_-]/g, '');
        if (!cleanText || !safeHash) {
          continue;
        }
        const localDest = `${VOICE_CACHE_DIR}/${safeHash}.mp3`;
        const exists = await RNFS.exists(localDest).catch(() => false);
        const stat = exists ? await RNFS.stat(localDest).catch(() => null) : null;
        if (stat && Number(stat.size) > 0) {
          persisted[cleanText] = localDest;
          ready += 1;
        } else {
          const remoteUrl = clip.downloadUrl
            ? clip.downloadUrl.startsWith('http')
              ? clip.downloadUrl
              : `${baseUrl}${clip.downloadUrl.startsWith('/') ? '' : '/'}${clip.downloadUrl}`
            : `${baseUrl}/api/voice/${encodeURIComponent(safeHash)}.mp3`;
          try {
            const dl = RNFS.downloadFile({
              fromUrl: remoteUrl,
              toFile: localDest,
              connectionTimeout: 15000,
              readTimeout: 30000,
              headers: {'ngrok-skip-browser-warning': '1'},
            });
            const res = await dl.promise;
            if (res.statusCode >= 200 && res.statusCode < 300) {
              persisted[cleanText] = localDest;
              ready += 1;
            }
          } catch {
            // Continue downloading remaining clips
          }
        }
        onProgress?.(Math.min(100, 10 + Math.round(((i + 1) / clips.length) * 90)));
      }

      await RNFS.writeFile(idxPath, JSON.stringify(persisted), 'utf8');
      await loadVoiceIndexFromDisk();
      return {success: true, clipCount: ready};
    } catch (err) {
      return {
        success: false,
        clipCount: 0,
        error: err instanceof Error ? err.message : 'Voice pack download failed.',
      };
    }
  },

  getActiveVoiceLabel(): string {
    return activeVoiceLabel;
  },

  getActiveChunkTexts(): string[] {
    return chunkQueue.map(c => c.text);
  },

  async getVoicesDetailed(): Promise<TtsVoiceInfo[]> {
    try {
      const voices = await ttsNative.voices();
      const targetLocale = resolveLocale('en');
      return [...voices].sort(
        (a, b) =>
          scoreVoiceForProfile(b, targetLocale) -
          scoreVoiceForProfile(a, targetLocale),
      );
    } catch {
      return [];
    }
  },

  async getEngines(): Promise<TtsEngineInfo[]> {
    try {
      if (typeof ttsNative.engines === 'function') {
        return await ttsNative.engines();
      }
      return [];
    } catch {
      return [];
    }
  },

  async setDefaultEngine(engineName: string): Promise<boolean> {
    try {
      if (typeof ttsNative.setDefaultEngine === 'function') {
        await ttsNative.setDefaultEngine(engineName);
        initialized = false;
        await this.init();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },

  async openVoiceDownloadInstaller(): Promise<boolean> {
    try {
      if (typeof ttsNative.requestInstallData === 'function') {
        await ttsNative.requestInstallData();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },

  async previewIndianVoice(): Promise<void> {
    await this.init();
    await loadVoiceIndexFromDisk();
    await applyPreferredVoice('en');
    const voiceId = getActiveNeuralVoiceId();
    const sample = HOMEPAGE_WELCOME_SCRIPT;
    if (shouldUseNeuralIndianVoice('en')) {
      const chunks = parseScriptToChunks(sample);
      await Promise.all(
        chunks.map(chunk =>
          fetchAndCacheNeuralClip(chunk.text, voiceId).catch(() => null),
        ),
      );
    }
    this.speak(sample, 'en');
  },

  async getAvailableLanguages(): Promise<string[]> {
    try {
      const voices = await ttsNative.voices();
      const installed = voices.filter(
        v => !v.notInstalled && !v.networkConnectionRequired && Boolean(v.language),
      );
      const unique = Array.from(new Set(installed.map(v => v.language)));
      return unique;
    } catch {
      return [];
    }
  },

  async isLanguageAvailableOffline(languageCode: string): Promise<boolean> {
    const installed = await this.getAvailableLanguages();
    const targetPrefix = languageCode.toLowerCase().split(/[-_]/)[0];
    return installed.some(lang =>
      lang.toLowerCase().startsWith(targetPrefix),
    );
  },

  async playWelcome(): Promise<boolean> {
    attachPlaybackListeners();
    if (!initialized) {
      await loadVoiceIndexFromDisk();
    }
    const store = useTtsStore.getState();

    // Never overlap existing section narration or duplicate welcome playback
    if (store.status === 'playing' || store.welcomeStatus === 'playing') {
      return false;
    }

    if (!OfflineAudioPlayer) {
      store.setWelcomeStatus(
        'unavailable',
        `${APPROVED_VOICE_PROFILE.displayName} audio player unavailable.`,
      );
      return false;
    }

    clearPauseTimer();
    try {
      ttsNative.stop();
    } catch {
      // Ignore native TTS stop errors
    }

    const customWelcome = findVoiceClipForText(HOMEPAGE_WELCOME_SCRIPT);
    const candidates = [
      customWelcome,
      OFFLINE_AUDIO_PATHS.welcomeSourceUri,
    ].filter((v): v is string => Boolean(v));

    if (!customWelcome && shouldUseNeuralIndianVoice('en')) {
      fetchAndCacheNeuralClip(HOMEPAGE_WELCOME_SCRIPT).catch(() => null);
    }

    activePlaybackMode = 'welcome_mp3';
    store.setWelcomeStatus('playing', null);

    const welcomeSpeed = 0.8; // Neural 0.40x scale (0.40 * 2.0)
    for (const source of candidates) {
      try {
        await OfflineAudioPlayer.playSource(source, welcomeSpeed);
        return true;
      } catch {
        // Try next bundled welcome clip path
      }
    }

    activePlaybackMode = 'offline_mp3';
    store.setWelcomeStatus(
      'unavailable',
      `${APPROVED_VOICE_PROFILE.displayName} welcome audio unavailable on device.`,
    );
    return false;
  },

  stopWelcome(): void {
    if (activePlaybackMode === 'welcome_mp3') {
      activePlaybackMode = 'offline_mp3';
      OfflineAudioPlayer?.stop().catch(() => undefined);
    }
    useTtsStore.getState().setWelcomeStatus('idle');
  },

  onFinish(callback: () => void): () => void {
    finishListeners.push(callback);
    return () => {
      finishListeners = finishListeners.filter(cb => cb !== callback);
    };
  },

  removeListeners(): void {
    clearPauseTimer();
    for (const sub of offlineAudioSubs) {
      try {
        sub.remove();
      } catch {
        // Ignore cleanup errors
      }
    }
    offlineAudioSubs = [];
    for (const item of eventSubscriptions) {
      try {
        if (item.sub && typeof item.sub.remove === 'function') {
          item.sub.remove();
        } else if (typeof ttsNative.removeEventListener === 'function') {
          ttsNative.removeEventListener(item.type, item.handler);
        }
      } catch {
        // Ignore cleanup errors
      }
    }
    eventSubscriptions = [];
    initialized = false;
  },
};

export default ttsService;

useSettingsStore.subscribe((state, prevState) => {
  if (state.voicePreference !== prevState.voicePreference) {
    lastAppliedVoiceKey = '';
    ttsService.reloadVoiceIndex().catch(() => undefined);
  }
});
