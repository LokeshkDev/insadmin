import Tts from 'react-native-tts';
import {useSettingsStore} from '../../store/settingsStore';
import {useTtsStore} from '../../store/ttsStore';

type TtsEventName =
  | 'tts-start'
  | 'tts-finish'
  | 'tts-cancel'
  | 'tts-error'
  | 'tts-progress';

interface TtsVoiceInfo {
  id: string;
  name: string;
  language: string;
  quality?: number;
  latency?: number;
  networkConnectionRequired?: boolean;
  notInstalled?: boolean;
}

interface TtsSubscription {
  remove?: () => void;
}

interface NativeTtsExtended {
  getInitStatus?: () => Promise<string>;
  requestInstallData?: () => Promise<void>;
  setDefaultRate: (rate: number, skipTransform?: boolean) => Promise<void> | void;
  setDefaultPitch: (pitch: number) => Promise<void> | void;
  setDefaultLanguage: (language: string) => Promise<void> | void;
  speak: (text: string, options?: Record<string, unknown>) => Promise<void> | void;
  stop: (onWordBoundary?: boolean) => Promise<boolean> | void;
  pause?: (onWordBoundary?: boolean) => Promise<boolean> | void;
  resume?: () => Promise<boolean> | void;
  voices: () => Promise<TtsVoiceInfo[]>;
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
  en: 'en-US',
  hi: 'hi-IN',
  ar: 'ar-SA',
  fr: 'fr-FR',
  de: 'de-DE',
  ja: 'ja-JP',
};

let initialized = false;
let nativePaused = false;
let finishListeners: Array<() => void> = [];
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
  if (!language) {
    return 'en-US';
  }
  const normalized = language.trim();
  if (LANGUAGE_LOCALE_MAP[normalized]) {
    return LANGUAGE_LOCALE_MAP[normalized];
  }
  const base = normalized.split(/[-_]/)[0]?.toLowerCase();
  if (base && LANGUAGE_LOCALE_MAP[base]) {
    return LANGUAGE_LOCALE_MAP[base];
  }
  return normalized;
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
  async init(): Promise<void> {
    if (initialized) {
      return;
    }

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
      await ttsNative.setDefaultPitch(1.0);
      await ttsNative.setDefaultLanguage('en-US');
      await ttsNative.requestInstallData?.();
    } catch {
      // Continue gracefully if voice defaults cannot be queried
    }

    this.removeListeners();
    registerListener('tts-start', handleTtsStart);
    registerListener('tts-finish', handleTtsFinish);
    registerListener('tts-cancel', handleTtsCancel);
    registerListener('tts-error', handleTtsError);
    registerListener('tts-progress', handleTtsProgress);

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

    try {
      ttsNative.stop();
    } catch {
      // Ignore stop error before speaking
    }

    if (language) {
      try {
        ttsNative.setDefaultLanguage(resolveLocale(language));
      } catch {
        // Fall back to current default language
      }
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
    useTtsStore.getState().setSpeechRate(clamped);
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
