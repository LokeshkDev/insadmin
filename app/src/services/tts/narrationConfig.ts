/**
 * Shared museum narration configuration for INS Rajali Aircraft Explorer.
 *
 * Uses free downloadable neural voices across the application:
 * - Dilip Young (Indian Male, en-IN)
 * - Mike (American Male, en-US)
 * with configurable punctuation pause baselines.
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
  voiceId: 'en-US-MikeNeural',
  displayName: 'Mike (American Male · Natural, en-US)',
  provider: 'Microsoft Edge Neural (Free Offline Download)',
  licenseNote: 'Free downloadable American Male (Mike) and Indian Male (Dilip Young) neural speech assets.',
} as const;

export interface IndianMaleVoiceOption {
  id: string;
  prefKey: string;
  label: string;
  shortLabel: string;
  badge: string;
  language: 'en-IN' | 'en-US';
  nativePitch: number;
}

export const FREE_INDIAN_MALE_VOICES: readonly IndianMaleVoiceOption[] = [
  {
    id: 'en-US-MikeNeural',
    prefKey: 'neural:en-US-MikeNeural',
    label: '🇺🇸 Mike (American Male · Natural, en-US Free)',
    shortLabel: 'Mike (en-US)',
    badge: 'Default · American Accent · Free Offline',
    language: 'en-US',
    nativePitch: 0.98,
  },
  {
    id: 'en-IN-DilipYoung',
    prefKey: 'neural:en-IN-DilipYoung',
    label: '🇮🇳 Dilip Young (Indian Male · Younger, en-IN Free)',
    shortLabel: 'Dilip Young (en-IN)',
    badge: 'Younger · +12Hz · Free Offline',
    language: 'en-IN',
    nativePitch: 1.12,
  },
];

export function resolveSelectedIndianVoiceProfile(
  voicePreference?: string,
): IndianMaleVoiceOption {
  const pref = (voicePreference || 'neural:en-US-MikeNeural').trim();
  if (pref.startsWith('neural:')) {
    const id = pref.slice('neural:'.length).trim();
    const matched = FREE_INDIAN_MALE_VOICES.find(v => v.id === id);
    if (matched) {
      return matched;
    }
  }
  return FREE_INDIAN_MALE_VOICES[0];
}

export function resolveSelectedIndianVoiceId(voicePreference?: string): string {
  return resolveSelectedIndianVoiceProfile(voicePreference).id;
}

export const HOMEPAGE_WELCOME_SCRIPT = 'Welcome to TUPOLEV 142M WALKTHROUGH MUSEUM.';

/**
 * Relative asset paths inside android/app/src/main/assets/
 */
export const OFFLINE_AUDIO_PATHS = {
  welcomeRelativeAsset: 'audio/welcome_prabhat.mp3',
  manifestRelativeAsset: 'audio/prabhat_manifest.json',
  welcomeSourceUri: 'asset://audio/welcome_prabhat.mp3',
} as const;

export interface VoiceManifestEntry {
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
