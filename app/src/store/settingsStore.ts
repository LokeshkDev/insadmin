import {create} from 'zustand';
import {createJSONStorage, persist} from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {NARRATION_TIMING} from '../services/tts/narrationConfig';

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
  setAssignedLocation: (location: string) => void;
  setLanguage: (language: string) => void;
  setKioskMode: (kioskMode: boolean) => void;
  setDeviceName: (deviceName: string) => void;
  setServerUrl: (serverUrl: string) => void;
  setLastSyncAt: (timestamp: string | null) => void;
  setAdminPin: (pin: string) => void;
  setVoiceoverEffectsEnabled: (enabled: boolean) => void;
  setSentencePauseMs: (pauseMs: number) => void;
  setIdleTimeoutMinutes: (minutes: number) => void;
  setVoicePreference: (voicePreference: string) => void;
  resetSettings: () => void;
}

const DEFAULT_SETTINGS = {
  assignedLocation: 'cockpit',
  language: 'en',
  kioskMode: false,
  deviceName: 'Kiosk-Station-01',
  serverUrl: 'https://insadminbak.onrender.com',
  lastSyncAt: null as string | null,
  adminPin: '202600',
  voiceoverEffectsEnabled: true,
  sentencePauseMs: NARRATION_TIMING.fullStopPauseMs,
  idleTimeoutMinutes: 30,
  voicePreference: 'neural:en-US-MikeNeural',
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
      setAdminPin: adminPin => set({adminPin}),
      setVoiceoverEffectsEnabled: voiceoverEffectsEnabled =>
        set({voiceoverEffectsEnabled}),
      setSentencePauseMs: sentencePauseMs => set({sentencePauseMs}),
      setIdleTimeoutMinutes: idleTimeoutMinutes => set({idleTimeoutMinutes}),
      setVoicePreference: voicePreference => set({voicePreference}),
      resetSettings: () => set({...DEFAULT_SETTINGS}),
    }),
    {
      name: 'navy-aircraft-museum-settings',
      storage: createJSONStorage(() => AsyncStorage),
      version: 5,
      migrate: (persistedState: unknown, version: number) => {
        const state = (persistedState as Record<string, unknown>) || {};
        if (
          version < 2 &&
          typeof state.sentencePauseMs === 'number' &&
          state.sentencePauseMs >= 500
        ) {
          state.sentencePauseMs = NARRATION_TIMING.fullStopPauseMs;
        }
        if (
          version < 5 ||
          state.voicePreference === 'indian_male' ||
          (typeof state.voicePreference === 'string' &&
            state.voicePreference.startsWith('neural:en-IN-Prabhat'))
        ) {
          state.voicePreference = 'neural:en-US-MikeNeural';
        }
        return state as unknown as SettingsState;
      },
    },
  ),
);

export const settingsStore = useSettingsStore;
export default useSettingsStore;
