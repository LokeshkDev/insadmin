import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Animated,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import axios from 'axios';
import {CommonActions} from '@react-navigation/native';
import {
  StackNavigationProp,
  StackScreenProps,
} from '@react-navigation/stack';
import {VisitorStackParamList} from '../navigation/VisitorNavigator';
import ScreenBackground from '../components/ScreenBackground/ScreenBackground';
import {
  RootStackParamList,
  useAdminAuth,
} from '../navigation/RootNavigator';
import {
  DEFAULT_ADMIN_PIN,
  OFFLINE_PIN_RECOVERY_CODE,
  sanitizeAdminPinInput,
  useSettingsStore,
} from '../store/settingsStore';
import {useReduceMotion, useShake} from '../theme/motion';
import {colors} from '../theme/colors';
import {typography} from '../theme/typography';
import {spacing} from '../theme/spacing';

type Props = StackScreenProps<VisitorStackParamList, 'AdminLogin'>;

const MAX_ATTEMPTS = 3;
const LOCKOUT_DURATION_SECONDS = 30;

const AdminLoginScreen: React.FC<Props> = ({navigation}) => {
  const {setAdminToken} = useAdminAuth();
  const serverUrl = useSettingsStore(state => state.serverUrl);
  const adminPin = useSettingsStore(state => state.adminPin);

  const [authMode, setAuthMode] = useState<'pin' | 'server'>('pin');
  const [pinInput, setPinInput] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [newResetPinInput, setNewResetPinInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutRemaining, setLockoutRemaining] = useState(0);
  const reduceMotion = useReduceMotion();
  const {translateX: shakeX, triggerShake} = useShake(reduceMotion);

  useEffect(() => {
    if (lockoutRemaining <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setLockoutRemaining(prev => {
        if (prev <= 1) {
          setFailedAttempts(0);
          setErrorMsg(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutRemaining]);

  const registerFailure = (msg: string) => {
    triggerShake();
    const nextCount = failedAttempts + 1;
    setFailedAttempts(nextCount);
    if (nextCount >= MAX_ATTEMPTS) {
      setLockoutRemaining(LOCKOUT_DURATION_SECONDS);
      setErrorMsg(
        `Too many failed attempts. Locked for ${LOCKOUT_DURATION_SECONDS} seconds.`,
      );
    } else {
      setErrorMsg(
        `${msg} (Attempt ${nextCount} of ${MAX_ATTEMPTS})`,
      );
    }
  };

  const enterAdminDashboard = async (token: string) => {
    await setAdminToken(token);
    setFailedAttempts(0);
    const rootNav =
      navigation.getParent<StackNavigationProp<RootStackParamList>>();
    if (rootNav) {
      rootNav.dispatch(
        CommonActions.reset({
          index: 0,
          routes: [{name: 'AdminNavigator'}],
        }),
      );
    }
  };

  const handlePinLogin = async () => {
    if (lockoutRemaining > 0 || loading) {
      return;
    }
    setStatusMsg(null);
    const trimmedPin = pinInput.trim();
    if (!trimmedPin) {
      triggerShake();
      setErrorMsg('Please enter the offline admin PIN.');
      return;
    }
    try {
      if (!useSettingsStore.persist.hasHydrated()) {
        await useSettingsStore.persist.rehydrate();
      }
    } catch {
      // Fall back to current in-memory store value
    }
    const latestStoredPin =
      sanitizeAdminPinInput(useSettingsStore.getState().adminPin) ||
      sanitizeAdminPinInput(adminPin) ||
      DEFAULT_ADMIN_PIN;
    if (trimmedPin !== latestStoredPin) {
      registerFailure('Invalid offline admin PIN.');
      return;
    }
    await enterAdminDashboard(`offline-local-admin-${Date.now()}`);
  };

  const handleOfflinePinReset = () => {
    setStatusMsg(null);
    const enteredCode = recoveryCodeInput.trim();
    if (!enteredCode) {
      triggerShake();
      setErrorMsg('Please enter the offline recovery code.');
      return;
    }
    if (enteredCode !== OFFLINE_PIN_RECOVERY_CODE) {
      triggerShake();
      setErrorMsg('Invalid offline recovery code.');
      return;
    }

    const rawNewPin = newResetPinInput.trim();
    if (rawNewPin.length > 0) {
      const cleanNew = sanitizeAdminPinInput(rawNewPin);
      if (!cleanNew) {
        triggerShake();
        setErrorMsg('New PIN must be 4 to 12 digits (numbers only).');
        return;
      }
      useSettingsStore.getState().setAdminPin(cleanNew);
      setStatusMsg('New offline Admin PIN saved.');
    } else {
      useSettingsStore.getState().resetAdminPin();
      setStatusMsg('Offline Admin PIN reset to factory default.');
    }

    setFailedAttempts(0);
    setLockoutRemaining(0);
    setErrorMsg(null);
    setRecoveryCodeInput('');
    setNewResetPinInput('');
    setPinInput('');
    setResetMode(false);
  };

  const handleServerLogin = async () => {
    if (lockoutRemaining > 0 || loading) {
      return;
    }
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setErrorMsg('Please enter both email and password.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const normalizedServer = serverUrl.trim().replace(/\/+$/, '');
      const response = await axios.post<{token?: string; accessToken?: string}>(
        `${normalizedServer}/api/auth/login`,
        {
          email: trimmedEmail,
          password,
        },
        {timeout: 10000},
      );

      const jwt = response.data?.token || response.data?.accessToken;
      if (!jwt) {
        registerFailure('Invalid response from authentication server.');
        return;
      }

      await enterAdminDashboard(jwt);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        if (err.response?.status === 401 || err.response?.status === 403) {
          registerFailure('Invalid email or password.');
        } else if (!err.response) {
          registerFailure('Authentication server unreachable. Use Offline PIN.');
        } else {
          registerFailure(
            `Authentication failed (HTTP ${err.response.status}).`,
          );
        }
      } else {
        registerFailure('Unable to complete login.');
      }
    } finally {
      setLoading(false);
    }
  };

  const isLocked = lockoutRemaining > 0;

  return (
    <ScreenBackground style={styles.container}>
      <TouchableOpacity
        style={styles.backBtn}
        onPress={() => navigation.goBack()}
        activeOpacity={0.75}>
        <Text style={styles.backBtnText}>← Return to Museum</Text>
      </TouchableOpacity>

      <Animated.View style={[styles.card, {transform: [{translateX: shakeX}]}]}>
        <Text style={styles.title}>🔐 ADMIN ACCESS</Text>
        <Text style={styles.subtitle}>
          Authorized Museum Staff Authentication
        </Text>

        <View style={styles.modeTabs}>
          <TouchableOpacity
            style={[
              styles.modeTab,
              authMode === 'pin' && styles.modeTabActive,
            ]}
            onPress={() => {
              setAuthMode('pin');
              setErrorMsg(null);
              setStatusMsg(null);
            }}>
            <Text
              style={[
                styles.modeTabText,
                authMode === 'pin' && styles.modeTabTextActive,
              ]}>
              Offline PIN
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.modeTab,
              authMode === 'server' && styles.modeTabActive,
            ]}
            onPress={() => {
              setAuthMode('server');
              setResetMode(false);
              setErrorMsg(null);
              setStatusMsg(null);
            }}>
            <Text
              style={[
                styles.modeTabText,
                authMode === 'server' && styles.modeTabTextActive,
              ]}>
              Sync Server Login
            </Text>
          </TouchableOpacity>
        </View>

        {authMode === 'pin' ? (
          resetMode ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Offline Recovery Code</Text>
              <TextInput
                value={recoveryCodeInput}
                onChangeText={val =>
                  setRecoveryCodeInput(val.replace(/\D+/g, '').slice(0, 12))
                }
                placeholder="Enter offline recovery code"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                secureTextEntry={true}
                maxLength={12}
                style={styles.input}
              />
              <Text style={styles.label}>
                New PIN (optional — leave blank for default)
              </Text>
              <TextInput
                value={newResetPinInput}
                onChangeText={val =>
                  setNewResetPinInput(val.replace(/\D+/g, '').slice(0, 12))
                }
                placeholder="New 4–12 digit PIN"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                secureTextEntry={true}
                maxLength={12}
                returnKeyType="done"
                onSubmitEditing={handleOfflinePinReset}
                style={styles.input}
              />
              <TouchableOpacity
                onPress={() => {
                  setResetMode(false);
                  setErrorMsg(null);
                  setRecoveryCodeInput('');
                  setNewResetPinInput('');
                }}
                style={styles.resetLinkBtn}>
                <Text style={styles.resetLinkText}>← Back to PIN Login</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.fieldGroup}>
              <TextInput
                value={pinInput}
                onChangeText={val =>
                  setPinInput(val.replace(/\D+/g, '').slice(0, 12))
                }
                placeholder="Enter Admin PIN"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                secureTextEntry={true}
                maxLength={12}
                returnKeyType="done"
                onSubmitEditing={handlePinLogin}
                editable={!isLocked && !loading}
                style={styles.input}
              />
              <TouchableOpacity
                onPress={() => {
                  setResetMode(true);
                  setErrorMsg(null);
                  setStatusMsg(null);
                }}
                style={styles.resetLinkBtn}>
                <Text style={styles.resetLinkText}>
                  Forgot / Reset PIN (Offline)?
                </Text>
              </TouchableOpacity>
            </View>
          )
        ) : (
          <>
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Admin Email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="admin@museum.local"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                editable={!isLocked && !loading}
                style={styles.input}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Enter password"
                placeholderTextColor={colors.textMuted}
                secureTextEntry={true}
                editable={!isLocked && !loading}
                style={styles.input}
              />
            </View>
          </>
        )}

        {statusMsg ? (
          <View style={styles.successBox}>
            <Text style={styles.successText}>{statusMsg}</Text>
          </View>
        ) : null}

        {errorMsg ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>
              {isLocked && !resetMode
                ? `Account locked. Please wait ${lockoutRemaining}s before retrying.`
                : errorMsg}
            </Text>
          </View>
        ) : null}

        <TouchableOpacity
          style={[
            styles.loginButton,
            ((isLocked && !resetMode) || loading) && styles.loginButtonDisabled,
          ]}
          disabled={(isLocked && !resetMode) || loading}
          onPress={
            authMode === 'pin'
              ? resetMode
                ? handleOfflinePinReset
                : handlePinLogin
              : handleServerLogin
          }
          activeOpacity={0.8}>
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.loginButtonText}>
              {resetMode
                ? 'Reset Offline PIN'
                : isLocked
                  ? `Locked (${lockoutRemaining}s)`
                  : authMode === 'pin'
                    ? 'Unlock Admin Panel'
                    : 'Login to Admin Panel'}
            </Text>
          )}
        </TouchableOpacity>
      </Animated.View>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  backBtn: {
    position: 'absolute',
    top: spacing.lg,
    left: spacing.lg,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  backBtnText: {
    color: colors.text,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  card: {
    width: 480,
    maxWidth: '90%',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.xl,
    gap: spacing.md,
  },
  title: {
    color: colors.accent,
    fontSize: typography.headingLG,
    fontWeight: typography.fontWeightBold,
    textAlign: 'center',
    letterSpacing: 1,
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: typography.bodySM,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 4,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: colors.accent,
  },
  modeTabText: {
    color: colors.textMuted,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightSemibold,
  },
  modeTabTextActive: {
    color: '#FFFFFF',
    fontWeight: typography.fontWeightBold,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    color: colors.text,
    fontSize: typography.bodySM,
    fontWeight: typography.fontWeightSemibold,
  },
  input: {
    height: 48,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    color: colors.text,
    fontSize: typography.bodyMD,
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: colors.error,
    borderWidth: 1,
    borderRadius: 10,
    padding: spacing.sm,
  },
  errorText: {
    color: colors.error,
    fontSize: typography.bodySM,
    textAlign: 'center',
  },
  successBox: {
    backgroundColor: 'rgba(21, 128, 61, 0.14)',
    borderColor: '#15803D',
    borderWidth: 1,
    borderRadius: 10,
    padding: spacing.sm,
  },
  successText: {
    color: '#15803D',
    fontSize: typography.bodySM,
    textAlign: 'center',
    fontWeight: typography.fontWeightSemibold,
  },
  resetLinkBtn: {
    alignSelf: 'flex-end',
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  resetLinkText: {
    color: colors.accent,
    fontSize: typography.caption,
    fontWeight: typography.fontWeightSemibold,
  },
  loginButton: {
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  loginButtonDisabled: {
    opacity: 0.45,
  },
  loginButtonText: {
    color: '#FFFFFF',
    fontSize: typography.bodyMD,
    fontWeight: typography.fontWeightBold,
  },
});

export default AdminLoginScreen;
