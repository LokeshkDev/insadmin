import {NativeEventEmitter, NativeModules} from 'react-native';
import RNFS from 'react-native-fs';
import Tts from 'react-native-tts';
import seedVoiceIndex from '../../assets/seed_voice_index.json';
import {useSettingsStore} from '../../store/settingsStore';
import {useTtsStore} from '../../store/ttsStore';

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
  pause: () => Promise<boolean>;
  resume: () => Promise<boolean>;
  stop: () => Promise<boolean>;
  setRate: (rate: number) => Promise<boolean>;
}

const OfflineAudioPlayer = NativeModules.OfflineAudioPlayer as
  | OfflineAudioNativeModule
  | undefined;

const VOICE_CACHE_INDEX_PATH = `${RNFS.DocumentDirectoryPath}/museum_voice/voice_index.json`;
let mergedVoiceIndex: Record<string, string> = {
  ...(seedVoiceIndex as Record<string, string>),
};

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
  const pref = useSettingsStore.getState().voicePreference || 'indian_female';
  if (pref === 'system_default' || pref.startsWith('voice:')) {
    return false;
  }
  return isEnglishLanguage(language);
}

function findVoiceClipForText(text: string): string | null {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) {
    return null;
  }
  return mergedVoiceIndex[clean] || null;
}

async function loadVoiceIndexFromDisk(): Promise<void> {
  const nextIndex: Record<string, string> = {
    ...(seedVoiceIndex as Record<string, string>),
  };
  try {
    const exists = await RNFS.exists(VOICE_CACHE_INDEX_PATH);
    if (exists) {
      const raw = await RNFS.readFile(VOICE_CACHE_INDEX_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.trim().length > 0) {
          nextIndex[k] = v;
        }
      }
    }
  } catch {
    // Keep bundled seed voice index if synced index is unreadable
  }
  mergedVoiceIndex = nextIndex;
}

let activeVoiceLabel = 'Neerja Neural · Indian Lady (en-IN Offline)';

let initialized = false;
let nativePaused = false;
let activePlaybackMode: 'offline_mp3' | 'native' = 'native';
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
let playbackGeneration = 0;

function clearPauseTimer() {
  if (sentencePauseTimer) {
    clearTimeout(sentencePauseTimer);
    sentencePauseTimer = null;
  }
}

function splitPlainSentences(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) {
    return [];
  }
  const matches = clean.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g);
  if (!matches) {
    return [clean];
  }
  return matches.map(s => s.trim()).filter(s => s.length > 0);
}

/**
 * Parses inline pause directives like `[pause:2s]`, `[pause:1.5]`, `[pause:500ms]`,
 * or `{{pause:3s}}` placed at specific sentences so the reader pauses at that exact
 * spot for the mentioned duration before continuing.
 */
function parseScriptToChunks(rawText: string): SpeechChunk[] {
  const normalized = rawText.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return [];
  }

  const tagRegex = /(?:\[|\{\{)\s*pause\s*:\s*(\d+(?:\.\d+)?)\s*(ms|s|sec|secs|seconds)?\s*(?:\]|\}\})/gi;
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
  const pref = useSettingsStore.getState().voicePreference || 'indian_female';
  const map =
    pref === 'system_default' ? SYSTEM_LOCALE_MAP : LANGUAGE_LOCALE_MAP;
  if (!language) {
    return pref === 'system_default' ? 'en-US' : 'en-IN';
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

function scoreIndianFemaleVoice(voice: TtsVoiceInfo): number {
  const idLower = (voice.id || '').toLowerCase();
  const nameLower = (voice.name || '').toLowerCase();
  const langLower = (voice.language || '').toLowerCase().replace('_', '-');
  let score = 0;

  if (langLower === 'en-in') {
    score += 100;
  } else if (langLower.startsWith('en-')) {
    score += 15;
  }

  // Known Google Speech Services Indian English female vs male voice signatures
  if (idLower.includes('enc') || nameLower.includes('enc')) {
    score += 45;
  } else if (idLower.includes('ahp') || idLower.includes('efl')) {
    score += 40;
  } else if (
    idLower.includes('female') ||
    nameLower.includes('female') ||
    nameLower.includes('woman') ||
    nameLower.includes('lady') ||
    nameLower.includes('aditi') ||
    nameLower.includes('raveena') ||
    nameLower.includes('kavya') ||
    nameLower.includes('veena') ||
    nameLower.includes('priya')
  ) {
    score += 42;
  } else if (
    idLower.includes('male') ||
    idLower.includes('ene') ||
    idLower.includes('ena') ||
    idLower.includes('enb')
  ) {
    score -= 20;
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
  const pref = useSettingsStore.getState().voicePreference || 'indian_female';
  const targetLocale = resolveLocale(language);

  try {
    await ttsNative.setDefaultLanguage(targetLocale);
  } catch {
    // Fallback if en-IN locale isn't installed on OEM engine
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
        activeVoiceLabel = `${exact.name || exact.id} (${exact.language})`;
        return activeVoiceLabel;
      }
    }

    if (pref !== 'system_default') {
      const targetPrefix = targetLocale.toLowerCase().split(/[-_]/)[0];
      const candidates = installed.filter(v => {
        const l = (v.language || '').toLowerCase();
        return targetPrefix === 'en'
          ? l.startsWith('en')
          : l.startsWith(targetPrefix);
      });
      const ranked = [...candidates].sort(
        (a, b) => scoreIndianFemaleVoice(b) - scoreIndianFemaleVoice(a),
      );
      const best = ranked[0];
      if (best && typeof ttsNative.setDefaultVoice === 'function') {
        await ttsNative.setDefaultVoice(best.id);
        await ttsNative.setDefaultPitch(1.04);
      }

      if (shouldUseNeuralIndianVoice(language) && Object.keys(mergedVoiceIndex).length > 0) {
        activeVoiceLabel = 'Neerja Neural · Indian Lady (en-IN Offline)';
        return activeVoiceLabel;
      }

      if (best) {
        activeVoiceLabel = `${best.name || best.id} (${best.language})`;
        return activeVoiceLabel;
      }
    }

    await ttsNative.setDefaultPitch(1.0);
    activeVoiceLabel = `System (${targetLocale})`;
  } catch {
    if (shouldUseNeuralIndianVoice(language) && Object.keys(mergedVoiceIndex).length > 0) {
      activeVoiceLabel = 'Neerja Neural · Indian Lady (en-IN Offline)';
    } else {
      activeVoiceLabel = `Default (${targetLocale})`;
    }
  }
  return activeVoiceLabel;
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
  const store = useTtsStore.getState();
  store.setCurrentText(chunk.text);
  store.setCurrentChunkText(chunk.text);
  store.setStatus('playing');
  store.setSentenceProgress(chunkIndex + 1, chunkQueue.length, false, 0);

  if (shouldUseNeuralIndianVoice(activeLanguage)) {
    const clipSource = findVoiceClipForText(chunk.text);
    if (clipSource && OfflineAudioPlayer) {
      activePlaybackMode = 'offline_mp3';
      const speedRate = Math.max(
        0.6,
        Math.min(1.6, (store.speechRate || 0.5) * 2.0),
      );
      OfflineAudioPlayer.playSource(clipSource, speedRate).catch(() => {
        if (
          generation === playbackGeneration &&
          useTtsStore.getState().status === 'playing'
        ) {
          activePlaybackMode = 'native';
          try {
            ttsNative.speak(chunk.text);
          } catch {
            store.setStatus('stopped');
          }
        }
      });
      return;
    }
  }

  activePlaybackMode = 'native';
  try {
    ttsNative.speak(chunk.text);
  } catch {
    store.setStatus('stopped');
  }
}

const handleTtsStart = () => {
  nativePaused = false;
  useTtsStore.getState().setStatus('playing');
};

const handleTtsFinish = () => {
  nativePaused = false;
  const store = useTtsStore.getState();
  const gen = playbackGeneration;

  if (store.status === 'stopped' || store.status === 'paused') {
    return;
  }

  const currentChunk = chunkQueue[chunkIndex];
  const hasNext = chunkIndex + 1 < chunkQueue.length;
  const defaultPauseMs = Math.max(
    0,
    useSettingsStore.getState().sentencePauseMs ?? 1000,
  );
  const pauseMs =
    currentChunk?.explicitPauseMs !== null &&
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

const handleTtsCancel = () => {
  nativePaused = false;
};

const handleTtsError = () => {
  clearPauseTimer();
  nativePaused = false;
  useTtsStore.getState().setStatus('stopped');
  useTtsStore.getState().setCurrentChunkText('');
  useTtsStore.getState().setSentenceProgress(0, 0, false, 0);
};

const handleOfflineAudioError = () => {
  const store = useTtsStore.getState();
  const chunk = chunkQueue[chunkIndex];
  if (
    activePlaybackMode === 'offline_mp3' &&
    store.status === 'playing' &&
    chunk
  ) {
    activePlaybackMode = 'native';
    try {
      ttsNative.speak(chunk.text);
      return;
    } catch {
      // Fall through to stopped state below
    }
  }
  handleTtsError();
};

const handleTtsProgress = (_event: Record<string, unknown>) => {
  if (useTtsStore.getState().status !== 'playing') {
    useTtsStore.getState().setStatus('playing');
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

export const ttsService = {
  async reloadVoiceIndex(): Promise<void> {
    await loadVoiceIndexFromDisk();
    await applyPreferredVoice(activeLanguage || 'en').catch(() => undefined);
  },

  async init(): Promise<void> {
    if (initialized) {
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
      await ttsNative.setDefaultRate(useTtsStore.getState().speechRate || 0.5);
      await ttsNative.setDefaultPitch(1.04);
      await applyPreferredVoice('en');
    } catch {
      // Continue gracefully if voice defaults cannot be queried
    }

    this.removeListeners();
    registerListener('tts-start', handleTtsStart);
    registerListener('tts-finish', handleTtsFinish);
    registerListener('tts-cancel', handleTtsCancel);
    registerListener('tts-error', handleTtsError);
    registerListener('tts-progress', handleTtsProgress);

    if (OfflineAudioPlayer && NativeModules.OfflineAudioPlayer) {
      const emitter = new NativeEventEmitter(NativeModules.OfflineAudioPlayer);
      offlineAudioSubs = [
        emitter.addListener('offline-audio-start', handleTtsStart),
        emitter.addListener('offline-audio-finish', handleTtsFinish),
        emitter.addListener('offline-audio-error', handleOfflineAudioError),
      ];
    }

    initialized = true;
  },

  speak(text: string, language?: string): void {
    const chunks = parseScriptToChunks(text);
    if (chunks.length === 0) {
      return;
    }

    playbackGeneration += 1;
    const gen = playbackGeneration;
    clearPauseTimer();
    nativePaused = false;
    chunkQueue = chunks;
    chunkIndex = 0;
    activeLanguage = language;

    OfflineAudioPlayer?.stop().catch(() => undefined);
    try {
      ttsNative.stop();
    } catch {
      // Ignore stop error before speaking
    }

    if (language) {
      applyPreferredVoice(language).catch(() => undefined);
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
      if (!wasBetween && typeof ttsNative.pause === 'function') {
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
    if (nativePaused && typeof ttsNative.resume === 'function') {
      try {
        ttsNative.resume();
        nativePaused = false;
        store.setStatus('playing');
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
  },

  async applyVoiceSettings(language?: string): Promise<string> {
    return applyPreferredVoice(language);
  },

  getActiveVoiceLabel(): string {
    return activeVoiceLabel;
  },

  async getVoicesDetailed(): Promise<TtsVoiceInfo[]> {
    try {
      const voices = await ttsNative.voices();
      return [...voices].sort(
        (a, b) => scoreIndianFemaleVoice(b) - scoreIndianFemaleVoice(a),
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
    await applyPreferredVoice('en');
    this.speak(
      'Namaste. Welcome to the INS Rajali Naval Museum. Tap any aircraft station to listen to its story.',
      'en',
    );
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
