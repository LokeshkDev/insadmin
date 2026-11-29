import {create} from 'zustand';

export type TtsStatus = 'idle' | 'playing' | 'paused' | 'stopped';

export interface TtsState {
  status: TtsStatus;
  currentText: string;
  currentInfoPointId: string | null;
  speechRate: number;
  currentSentenceIndex: number;
  totalSentences: number;
  isBetweenSentences: boolean;
  activePauseMs: number;
  currentChunkText: string;
  setStatus: (status: TtsStatus) => void;
  setCurrentText: (text: string) => void;
  setCurrentInfoPointId: (infoPointId: string | null) => void;
  setSpeechRate: (rate: number) => void;
  setSentenceProgress: (
    index: number,
    total: number,
    betweenSentences: boolean,
    activePauseMs?: number,
  ) => void;
  setCurrentChunkText: (text: string) => void;
}

export const useTtsStore = create<TtsState>(set => ({
  status: 'idle',
  currentText: '',
  currentInfoPointId: null,
  speechRate: 0.5,
  currentSentenceIndex: 0,
  totalSentences: 0,
  isBetweenSentences: false,
  activePauseMs: 0,
  currentChunkText: '',
  setStatus: status => set({status}),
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
  setCurrentChunkText: currentChunkText => set({currentChunkText}),
}));

export const ttsStore = useTtsStore;
export default useTtsStore;
