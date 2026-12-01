import {create} from 'zustand';

export type TtsStatus = 'idle' | 'playing' | 'paused' | 'stopped';
export type WelcomeAudioStatus = 'idle' | 'playing' | 'unavailable';

export interface TtsState {
  status: TtsStatus;
  welcomeStatus: WelcomeAudioStatus;
  audioUnavailableReason: string | null;
  currentText: string;
  currentInfoPointId: string | null;
  speechRate: number;
  currentSentenceIndex: number;
  totalSentences: number;
  isBetweenSentences: boolean;
  activePauseMs: number;
  chunkDurationMs: number;
  chunkProgress: number;
  currentChunkText: string;
  setStatus: (status: TtsStatus) => void;
  setWelcomeStatus: (status: WelcomeAudioStatus, reason?: string | null) => void;
  setAudioUnavailableReason: (reason: string | null) => void;
  setCurrentText: (text: string) => void;
  setCurrentInfoPointId: (infoPointId: string | null) => void;
  setSpeechRate: (rate: number) => void;
  setSentenceProgress: (
    index: number,
    total: number,
    betweenSentences: boolean,
    activePauseMs?: number,
  ) => void;
  setChunkDurationMs: (durationMs: number) => void;
  setChunkProgress: (progress: number) => void;
  setCurrentChunkText: (text: string) => void;
}

export const useTtsStore = create<TtsState>(set => ({
  status: 'idle',
  welcomeStatus: 'idle',
  audioUnavailableReason: null,
  currentText: '',
  currentInfoPointId: null,
  speechRate: 0.45,
  currentSentenceIndex: 0,
  totalSentences: 0,
  isBetweenSentences: false,
  activePauseMs: 0,
  chunkDurationMs: 0,
  chunkProgress: 0,
  currentChunkText: '',
  setStatus: status => set({status}),
  setWelcomeStatus: (welcomeStatus, reason = undefined) =>
    set(state => ({
      welcomeStatus,
      audioUnavailableReason:
        reason === undefined ? state.audioUnavailableReason : reason,
    })),
  setAudioUnavailableReason: audioUnavailableReason =>
    set({audioUnavailableReason}),
  setCurrentText: currentText => set({currentText}),
  setCurrentInfoPointId: currentInfoPointId => set({currentInfoPointId}),
  setSpeechRate: speechRate => set({speechRate}),
  setSentenceProgress: (
    currentSentenceIndex,
    totalSentences,
    isBetweenSentences,
    activePauseMs = 0,
  ) =>
    set({
      currentSentenceIndex,
      totalSentences,
      isBetweenSentences,
      activePauseMs,
    }),
  setChunkDurationMs: chunkDurationMs => set({chunkDurationMs}),
  setChunkProgress: chunkProgress =>
    set({chunkProgress: Math.max(0, Math.min(1, chunkProgress))}),
  setCurrentChunkText: currentChunkText => set({currentChunkText}),
}));

export const ttsStore = useTtsStore;
export default useTtsStore;
