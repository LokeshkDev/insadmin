import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import {
  CommonActions,
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import {createStackNavigator} from '@react-navigation/stack';
import EncryptedStorage from 'react-native-encrypted-storage';
import VisitorNavigator, {VisitorStackParamList} from './VisitorNavigator';
import AdminNavigator, {AdminStackParamList} from './AdminNavigator';
import {autoSyncIfNeeded} from '../services/sync/onlineSyncService';
import {ttsService} from '../services/tts/ttsService';
import {useSettingsStore} from '../store/settingsStore';
import {useTtsStore} from '../store/ttsStore';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';

export const ADMIN_TOKEN_STORAGE_KEY = 'navy_museum_admin_token';

export type RootStackParamList = {
  VisitorNavigator:
    | {screen?: keyof VisitorStackParamList; params?: unknown}
    | undefined;
  AdminNavigator:
    | {screen?: keyof AdminStackParamList; params?: unknown}
    | undefined;
};

interface AdminAuthContextValue {
  hasAdminToken: boolean;
  setAdminToken: (token: string) => Promise<void>;
  clearAdminToken: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue>({
  hasAdminToken: false,
  setAdminToken: async () => undefined,
  clearAdminToken: async () => undefined,
});

export function useAdminAuth(): AdminAuthContextValue {
  return useContext(AdminAuthContext);
}

const RootStack = createStackNavigator<RootStackParamList>();
export const rootNavigationRef = createNavigationContainerRef<RootStackParamList>();

const RootNavigator: React.FC = () => {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [hasAdminToken, setHasAdminToken] = useState(false);

  const idleTimeoutMinutes = useSettingsStore(
    state => state.idleTimeoutMinutes,
  );
  const ttsStatus = useTtsStore(state => state.status);

  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setAdminToken = useCallback(async (token: string) => {
    await EncryptedStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
    setHasAdminToken(true);
  }, []);

  const clearAdminToken = useCallback(async () => {
    try {
      await EncryptedStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore missing key
    }
    setHasAdminToken(false);
  }, []);

  const returnToEntryOnIdle = useCallback(async () => {
    if (useTtsStore.getState().status === 'playing') {
      return;
    }
    if (!rootNavigationRef.isReady()) {
      return;
    }
    const currentRoute = rootNavigationRef.getCurrentRoute();
    if (currentRoute?.name === 'Entry' || currentRoute?.name === 'Splash') {
      return;
    }

    ttsService.stop();
    await clearAdminToken();

    rootNavigationRef.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [
          {
            name: 'VisitorNavigator',
            params: {screen: 'Entry'},
          },
        ],
      }),
    );
  }, [clearAdminToken]);

  const scheduleIdleTimer = useCallback(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    const minutes = Math.max(1, idleTimeoutMinutes || 30);
    const timeoutMs = minutes * 60 * 1000;
    idleTimerRef.current = setTimeout(() => {
      returnToEntryOnIdle();
    }, timeoutMs);
  }, [idleTimeoutMinutes, returnToEntryOnIdle]);

  useEffect(() => {
    let mounted = true;
    const verifyToken = async () => {
      try {
        const token = await EncryptedStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
        if (mounted) {
          setHasAdminToken(Boolean(token && token.trim().length > 0));
        }
      } catch {
        if (mounted) {
          setHasAdminToken(false);
        }
      } finally {
        if (mounted) {
          setCheckingAuth(false);
        }
      }
    };
    verifyToken();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    scheduleIdleTimer();
    return () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [scheduleIdleTimer, ttsStatus]);

  useEffect(() => {
    let wasConnected = false;
    NetInfo.fetch()
      .then(state => {
        const online = Boolean(state.isConnected);
        wasConnected = online;
        if (online) {
          autoSyncIfNeeded();
        }
      })
      .catch(() => undefined);

    const unsubNet = NetInfo.addEventListener(state => {
      const online = Boolean(state.isConnected);
      if (online && !wasConnected) {
        autoSyncIfNeeded();
      }
      wasConnected = online;
    });

    // Periodic check while connected so newly published updates pull automatically
    const pollInterval = setInterval(() => {
      autoSyncIfNeeded();
    }, 30000);

    return () => {
      unsubNet();
      clearInterval(pollInterval);
    };
  }, []);

  if (checkingAuth) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.loadingText}>Initializing INS Rajali System...</Text>
      </View>
    );
  }

  return (
    <AdminAuthContext.Provider
      value={{hasAdminToken, setAdminToken, clearAdminToken}}>
      <View
        style={styles.rootWrap}
        onStartShouldSetResponderCapture={() => {
          scheduleIdleTimer();
          return false;
        }}>
        <NavigationContainer
          ref={rootNavigationRef}
          onStateChange={scheduleIdleTimer}>
          <RootStack.Navigator
            initialRouteName={
              hasAdminToken ? 'AdminNavigator' : 'VisitorNavigator'
            }
            screenOptions={{
              headerShown: false,
              gestureEnabled: false,
            }}>
            <RootStack.Screen
              name="VisitorNavigator"
              component={VisitorNavigator}
            />
            <RootStack.Screen
              name="AdminNavigator"
              component={AdminNavigator}
            />
          </RootStack.Navigator>
        </NavigationContainer>
      </View>
    </AdminAuthContext.Provider>
  );
};

const styles = StyleSheet.create({
  rootWrap: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    color: colors.textMuted,
    fontSize: typography.bodyMD,
  },
});

export default RootNavigator;
