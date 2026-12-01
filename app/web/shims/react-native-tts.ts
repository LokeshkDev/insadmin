/* eslint-disable @typescript-eslint/no-explicit-any */

type Handler = (event: Record<string, unknown>) => void;
type TtsEvent =
  | 'tts-start'
  | 'tts-finish'
  | 'tts-cancel'
  | 'tts-error'
  | 'tts-progress';

const listeners: Record<string, Set<Handler>> = {};

function emit(type: TtsEvent, payload: Record<string, unknown> = {}): void {
  const handlers = listeners[type];
  if (!handlers) {
    return;
  }
  handlers.forEach(handler => {
    try {
      handler(payload);
    } catch {
      // ignore subscriber errors
    }
  });
}

function getSynth(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    return null;
  }
  return window.speechSynthesis;
}

let defaultRate = 0.5;
let defaultPitch = 1;
let defaultLanguage = 'en-US';
let defaultVoiceId: string | null = null;

const Tts = {
  addEventListener(type: TtsEvent, handler: Handler): {remove: () => void} {
    if (!listeners[type]) {
      listeners[type] = new Set();
    }
    listeners[type].add(handler);
    return {
      remove: () => Tts.removeEventListener(type, handler),
    };
  },

  removeEventListener(type: TtsEvent, handler: Handler): void {
    listeners[type]?.delete(handler);
  },

  setDefaultRate(rate: number): void {
    defaultRate = rate;
  },

  setDefaultPitch(pitch: number): void {
    defaultPitch = pitch;
  },

  setDefaultLanguage(language: string): void {
    defaultLanguage = language;
  },

  setDefaultVoice(voiceId: string): void {
    defaultVoiceId = voiceId;
  },

  async getInitStatus(): Promise<string> {
    return 'success';
  },

  async requestInstallEngine(): Promise<boolean> {
    return true;
  },

  async requestInstallData(): Promise<void> {
    return undefined;
  },

  async setDefaultEngine(_engineName: string): Promise<boolean> {
    return true;
  },

  async engines(): Promise<Array<{name: string; label: string; default: boolean}>> {
    return [{name: 'web', label: 'Browser Speech Synthesis', default: true}];
  },

  async voices(): Promise<
    Array<{
      id: string;
      name: string;
      language: string;
      quality: number;
      latency: number;
      networkConnectionRequired: boolean;
      notInstalled: boolean;
    }>
  > {
    const synth = getSynth();
    const voices = synth ? synth.getVoices() : [];
    return voices.map((voice, index) => ({
      id: voice.voiceURI || voice.name || `voice-${index}`,
      name: voice.name || `Voice ${index + 1}`,
      language: voice.lang || 'en-US',
      quality: 80,
      latency: 0,
      networkConnectionRequired: false,
      notInstalled: !voice.localService,
    }));
  },

  speak(text: string): void {
    const synth = getSynth();
    if (!synth) {
      emit('tts-error', {message: 'Speech synthesis unavailable'});
      return;
    }

    try {
      synth.cancel();
    } catch {
      // ignore
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = defaultLanguage;
    utterance.rate = Math.max(0.5, Math.min(2, defaultRate * 1.6));
    utterance.pitch = Math.max(0.5, Math.min(2, defaultPitch));

    if (defaultVoiceId) {
      const match = synth
        .getVoices()
        .find(
          voice =>
            voice.voiceURI === defaultVoiceId || voice.name === defaultVoiceId,
        );
      if (match) {
        utterance.voice = match;
      }
    }

    utterance.onstart = () => emit('tts-start');
    utterance.onend = () => emit('tts-finish');
    utterance.onerror = () => emit('tts-error');
    utterance.onboundary = e =>
      emit('tts-progress', {
        location: e.charIndex,
        end: e.charIndex + (e.charLength || 1),
      });

    synth.speak(utterance);
  },

  stop(): boolean {
    const synth = getSynth();
    if (synth) {
      try {
        synth.cancel();
      } catch {
        // ignore
      }
    }
    emit('tts-cancel');
    return true;
  },

  pause(): boolean {
    getSynth()?.pause();
    return true;
  },

  resume(): boolean {
    getSynth()?.resume();
    return true;
  },
};

export default Tts;
