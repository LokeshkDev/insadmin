/* eslint-disable @typescript-eslint/no-explicit-any */

// Browser preview networking. The app is offline-first, but the preview should
// be able to reach the real sync server, so mirror the browser's online state
// instead of hard-coding "offline".
type NetInfoState = {
  type: 'wifi' | 'none';
  isConnected: boolean;
  isInternetReachable: boolean;
  details: null;
};

function readBrowserState(): NetInfoState {
  const online =
    typeof navigator === 'undefined' ? true : Boolean(navigator.onLine);
  return {
    type: online ? 'wifi' : 'none',
    isConnected: online,
    isInternetReachable: online,
    details: null,
  };
}

let STATE = readBrowserState();
const listeners = new Set<(state: NetInfoState) => void>();

function notify(): void {
  STATE = readBrowserState();
  listeners.forEach(listener => listener({...STATE}));
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
}

const NetInfo = {
  async fetch(): Promise<NetInfoState> {
    return {...readBrowserState()};
  },
  async refresh(): Promise<NetInfoState> {
    return {...readBrowserState()};
  },
  addEventListener(listener: (state: NetInfoState) => void): () => void {
    listeners.add(listener);
    listener({...readBrowserState()});
    return () => listeners.delete(listener);
  },
  useNetInfo(): NetInfoState {
    return {...readBrowserState()};
  },
  configure(): void {
    return undefined;
  },
};

export default NetInfo;
