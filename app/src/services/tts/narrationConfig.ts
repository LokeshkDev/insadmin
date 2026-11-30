/**
 * Shared museum narration configuration for INS Rajali Aircraft Explorer.
 *
 * Centralizes punctuation pause baselines and offline Dilip audio asset manifest
 * paths so every narration source across the app stays synchronized.
 */
export interface NarrationTimingConfig {
  /** Brief phrase break after a comma (baseline: 0.025 s = 25 ms). */
  commaPauseMs: number;
  /** Sentence-ending pause after a full stop / period (baseline: 0.03 s = 30 ms). */
  fullStopPauseMs: number;
  /** Disallow live network TTS calls during visitor sessions (offline-only). */
  offlineOnlyVisitorPlayback: boolean;
}

export const NARRATION_TIMING: NarrationTimingConfig = {
  commaPauseMs: 25,
  fullStopPauseMs: 30,
  offlineOnlyVisitorPlayback: true,
};

export const APPROVED_VOICE_PROFILE = {
  voiceId: 'Dilip',
  displayName: 'Dilip (Younger Male, Indian English)',
  provider: 'Narakeet',
  directoryUrl: 'https://www.narakeet.com/languages/',
  licenseNote:
    'Requires a paid Narakeet commercial credit pack and official audio export for offline public museum exhibition.',
} as const;

export const HOMEPAGE_WELCOME_SCRIPT = 'Welcome to I N S RAJALI.';

/**
 * Relative asset paths inside android/app/src/main/assets/
 */
export const OFFLINE_AUDIO_PATHS = {
  welcomeRelativeAsset: 'audio/welcome_dilip.mp3',
  manifestRelativeAsset: 'audio/dilip_manifest.json',
  welcomeSourceUri: 'asset://audio/welcome_dilip.mp3',
} as const;

export interface DilipManifestEntry {
  contentId?: string;
  sectionId?: string;
  language: string;
  voiceId: string;
  version?: string;
  script?: string;
  introFile?: string;
  narrationFile?: string;
  promptFile?: string;
}

/**
 * Computes the configurable punctuation pause duration (ms) right after a
 * spoken phrase or sentence based on its trailing punctuation mark.
 */
export function resolvePunctuationPauseMs(
  text: string,
  overrideFullStopMs?: number,
): number {
  const trimmed = (text || '').trim();
  if (!trimmed) {
    return 0;
  }
  const lastChar = trimmed.charAt(trimmed.length - 1);
  if (lastChar === ',' || lastChar === ';') {
    return NARRATION_TIMING.commaPauseMs;
  }
  if (typeof overrideFullStopMs === 'number' && overrideFullStopMs >= 0) {
    return overrideFullStopMs;
  }
  return NARRATION_TIMING.fullStopPauseMs;
}
