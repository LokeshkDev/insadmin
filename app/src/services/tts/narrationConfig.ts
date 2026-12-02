/**
 * Shared museum narration configuration for INS Rajali Aircraft Explorer.
 *
 * Uses the free downloadable Indian Male neural voice (en-IN-PrabhatNeural)
 * bundled offline across the entire application, with configurable punctuation
 * pause baselines.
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
  voiceId: 'en-IN-PrabhatNeural',
  displayName: 'Prabhat (Indian Male, en-IN Offline)',
  provider: 'Microsoft Edge Neural (Offline Bundled)',
  licenseNote: 'Bundled offline Indian Male neural speech assets.',
} as const;

export interface IndianMaleVoiceOption {
  id: string;
  prefKey: string;
  label: string;
  shortLabel: string;
  badge: string;
}

export const FREE_INDIAN_MALE_VOICES: readonly IndianMaleVoiceOption[] = [
  {
    id: 'en-IN-PrabhatYoung',
    prefKey: 'neural:en-IN-PrabhatYoung',
    label: '🇮🇳 Prabhat Young (Indian Male · Energetic, en-IN)',
    shortLabel: 'Prabhat Young (en-IN)',
    badge: 'Young · +7Hz · Free Offline',
  },
  {
    id: 'en-IN-PrabhatWarm',
    prefKey: 'neural:en-IN-PrabhatWarm',
    label: '🇮🇳 Prabhat Warm (Indian Guide · Natural, en-IN)',
    shortLabel: 'Prabhat Warm (en-IN)',
    badge: 'Warm · +4Hz · Free Offline',
  },
  {
    id: 'en-IN-PrabhatNeural',
    prefKey: 'indian_male',
    label: '🇮🇳 Prabhat Classic (Indian Male · Standard, en-IN)',
    shortLabel: 'Prabhat Classic (en-IN)',
    badge: 'Bundled · Standard',
  },
];

export function resolveSelectedIndianVoiceId(voicePreference?: string): string {
  const pref = (voicePreference || 'indian_male').trim();
  if (pref.startsWith('neural:')) {
    const id = pref.slice('neural:'.length).trim();
    if (FREE_INDIAN_MALE_VOICES.some(v => v.id === id)) {
      return id;
    }
  }
  return APPROVED_VOICE_PROFILE.voiceId;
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
