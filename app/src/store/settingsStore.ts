import {create} from 'zustand';
import {createJSONStorage, persist} from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {NARRATION_TIMING} from '../services/tts/narrationConfig';

export const DEFAULT_ADMIN_PIN = '202600';
export const OFFLINE_PIN_RECOVERY_CODE = '312142';

export function sanitizeAdminPinInput(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    return null;
  }
  const clean = String(raw).trim();
  if (!/^\d{4,12}$/.test(clean)) {
    return null;
  }
  return clean;
}

export interface SettingsState {
  assignedLocation: string;
  language: string;
  kioskMode: boolean;
  deviceName: string;
  serverUrl: string;
  lastSyncAt: string | null;
  adminPin: string;
  voiceoverEffectsEnabled: boolean;
  sentencePauseMs: number;
  idleTimeoutMinutes: number;
  voicePreference: string;
  speechRate: number;
  setAssignedLocation: (location: string) => void;
  setLanguage: (language: string) => void;
  setKioskMode: (kioskMode: boolean) => void;
  setDeviceName: (deviceName: string) => void;
  setServerUrl: (serverUrl: string) => void;
  setLastSyncAt: (timestamp: string | null) => void;
  setAdminPin: (pin: string) => void;
  resetAdminPin: () => void;
  setVoiceoverEffectsEnabled: (enabled: boolean) => void;
  setSentencePauseMs: (pauseMs: number) => void;
  setIdleTimeoutMinutes: (minutes: number) => void;
  setVoicePreference: (voicePreference: string) => void;
  setSpeechRate: (speechRate: number) => void;
  resetSettings: () => void;
}

const DEFAULT_SETTINGS = {
  assignedLocation: 'cockpit',
  language: 'en',
  kioskMode: false,
  deviceName: 'Kiosk-Station-01',
  serverUrl: 'https://insadminbak.onrender.com',
  lastSyncAt: null as string | null,
  adminPin: DEFAULT_ADMIN_PIN,
  voiceoverEffectsEnabled: true,
  sentencePauseMs: NARRATION_TIMING.fullStopPauseMs,
  idleTimeoutMinutes: 30,
  voicePreference: 'neural:en-IN-NeerjaNeural',
  speechRate: 0.45,
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    set => ({
      ...DEFAULT_SETTINGS,
      setAssignedLocation: assignedLocation => set({assignedLocation}),
      setLanguage: language => set({language}),
      setKioskMode: kioskMode => set({kioskMode}),
      setDeviceName: deviceName => set({deviceName}),
      setServerUrl: serverUrl => set({serverUrl}),
      setLastSyncAt: lastSyncAt => set({lastSyncAt}),
      setAdminPin: adminPin => {
        const clean = sanitizeAdminPinInput(adminPin);
        if (clean) {
          set({adminPin: clean});
        }
      },
      resetAdminPin: () => set({adminPin: DEFAULT_ADMIN_PIN}),
      setVoiceoverEffectsEnabled: voiceoverEffectsEnabled =>
        set({voiceoverEffectsEnabled}),
      setSentencePauseMs: sentencePauseMs => set({sentencePauseMs}),
      setIdleTimeoutMinutes: idleTimeoutMinutes => set({idleTimeoutMinutes}),
      setVoicePreference: voicePreference => set({voicePreference}),
      setSpeechRate: speechRate => set({speechRate}),
      resetSettings: () => set({...DEFAULT_SETTINGS}),
    }),
    {
      name: 'navy-aircraft-museum-settings',
      storage: createJSONStorage(() => AsyncStorage),
      version: 8,
      migrate: (persistedState: unknown, version: number) => {
        const state = (persistedState as Record<string, unknown>) || {};
        if (
          version < 2 &&
          typeof state.sentencePauseMs === 'number' &&
          state.sentencePauseMs >= 500
        ) {
          state.sentencePauseMs = NARRATION_TIMING.fullStopPauseMs;
        }
        const savedPref =
          typeof state.voicePreference === 'string' ? state.voicePreference : '';
        if (
          version < 7 ||
          savedPref === 'indian_male' ||
          savedPref === 'neural:en-IN-HimeshNeural' ||
          savedPref === 'neural:en-US-MikeNeural' ||
          savedPref === 'neural:en-IN-DilipYoung' ||
          savedPref.startsWith('neural:en-IN-Prabhat') ||
          savedPref.startsWith('neural:zh-CN-')
        ) {
          state.voicePreference = 'neural:en-IN-NeerjaNeural';
        }
        if (typeof state.speechRate !== 'number' || !Number.isFinite(state.speechRate)) {
          state.speechRate = 0.45;
        }
        state.adminPin =
          sanitizeAdminPinInput(state.adminPin) || DEFAULT_ADMIN_PIN;
        return state as unknown as SettingsState;
      },
    },
  ),
);

export const settingsStore = useSettingsStore;
export default useSettingsStore;
