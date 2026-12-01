import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import AutoCaresLogo from '../components/autocares-logo';
import { customAlert } from '../components/custom-alert';
import { theme } from '../constants/autocares-theme';
import { isPasswordRecoveryUrl } from '../lib/auth-recovery';
import { replace } from '../lib/nav';
import { supabase } from '../lib/supabase';
import { useAuth } from '../providers/auth-provider';

const MIN_PASSWORD_LENGTH = 8;

export default function ResetPasswordScreen() {
  const insets = useSafeAreaInsets();
  const {
    session,
    isLoading,
    isPasswordRecovery,
    recoveryStatus,
    recoveryError,
    processRecoveryUrl,
    clearRecoveryState,
  } = useAuth();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [sessionExpiredError, setSessionExpiredError] = useState<string | null>(null);

  useEffect(() => {
    // Ensure native splash hides immediately when opened directly via deep link
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    if (recoveryStatus !== 'idle' || isPasswordRecovery) return;

    Linking.getInitialURL()
      .then((initialUrl) => {
        if (initialUrl && isPasswordRecoveryUrl(initialUrl)) {
          processRecoveryUrl(initialUrl).catch(() => {});
        }
      })
      .catch(() => {});
  }, [recoveryStatus, isPasswordRecovery, processRecoveryUrl]);

  function navigateToLogin() {
    clearRecoveryState();
    replace('/login');
  }

  function navigateToForgotPassword() {
    clearRecoveryState();
    replace('/forgot-password');
  }

  async function handleUpdatePassword() {
    setFormError(null);

    if (!newPassword || !confirmPassword) {
      const msg = 'Please enter and confirm your new password.';
      setFormError(msg);
      customAlert.warning('Missing details', msg);
      return;
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      const msg = `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
      setFormError(msg);
      customAlert.warning('Password too short', msg);
      return;
    }

    if (newPassword !== confirmPassword) {
      const msg = 'Passwords do not match. Please enter the same password in both fields.';
      setFormError(msg);
      customAlert.warning('Passwords do not match', msg);
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        const lower = (error.message || '').toLowerCase();
        if (
          lower.includes('expired') ||
          lower.includes('invalid') ||
          lower.includes('session') ||
          lower.includes('token') ||
          error.status === 401 ||
          error.status === 403
        ) {
          const expiredMsg =
            'Your password reset session has expired or is invalid. Please request a new reset link.';
          setSessionExpiredError(expiredMsg);
          customAlert.error('Reset link expired', expiredMsg);
          return;
        }

        const msg = error.message || 'Unable to update your password. Please try again.';
        setFormError(msg);
        customAlert.error('Update failed', msg);
        return;
      }

      clearRecoveryState();
      await supabase.auth.signOut().catch(() => {});
      setIsSuccess(true);
      customAlert.success(
        'Password updated',
        'Your password has been reset successfully. Please sign in with your new password.',
        () => replace('/login')
      );
    } catch (err: any) {
      const msg = err?.message || 'Unable to update password. Please check your connection.';
      setFormError(msg);
      customAlert.error('Update failed', msg);
    } finally {
      setIsSubmitting(false);
    }
  }

  const isVerifyingLink = isLoading || recoveryStatus === 'verifying';
  const hasActiveRecoverySession =
    !isVerifyingLink && Boolean(session) && (isPasswordRecovery || recoveryStatus === 'ready');
  const activeError = sessionExpiredError || recoveryError;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContainer,
          {
            paddingTop: Math.max(insets.top, 24) + 16,
            paddingBottom: Math.max(insets.bottom, 24) + 16,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.cardContainer}>
          {/* Logo & Brand Header */}
          <View style={styles.logoWrapper}>
            <AutoCaresLogo size="hero" />
            <View style={styles.accentBadge}>
              <Text style={styles.accentBadgeText}>PASSWORD RESET</Text>
            </View>
          </View>

          {isSuccess ? (
            <View style={styles.statusCardSuccess}>
              <View style={styles.statusIconCircle}>
                <Ionicons name="checkmark-circle" size={32} color={theme.colors.success} />
              </View>
              <Text style={styles.statusTitle}>Password Updated</Text>
              <Text style={styles.statusBody}>
                Your AutoCares password has been updated. Sign in with your new password to
                continue.
              </Text>
              <Pressable
                style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
                onPress={navigateToLogin}>
                <Text style={styles.buttonText}>Back to Login</Text>
              </Pressable>
            </View>
          ) : isVerifyingLink ? (
            <View style={styles.verifyingBox}>
              <ActivityIndicator size="large" color={theme.colors.primary} />
              <Text style={styles.verifyingTitle}>Verifying reset link...</Text>
              <Text style={styles.verifyingSub}>
                Please wait while we validate your password recovery session.
              </Text>
            </View>
          ) : activeError || !hasActiveRecoverySession ? (
            <View style={styles.statusCardError}>
              <View style={styles.statusIconCircle}>
                <Ionicons name="alert-circle-outline" size={32} color={theme.colors.danger} />
              </View>
              <Text style={styles.statusTitle}>Reset Link Unavailable</Text>
              <Text style={styles.statusBody}>
                {activeError ||
                  'Open the password reset link sent to your email to continue, or request a new link below.'}
              </Text>
              <Pressable
                style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
                onPress={navigateToForgotPassword}>
                <Text style={styles.buttonText}>Request New Reset Link</Text>
              </Pressable>
              <Pressable style={styles.backWrapper} onPress={navigateToLogin}>
                <Text style={styles.back}>Back to Login</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <Text style={styles.title}>Create New Password</Text>
              <Text style={styles.subtitle}>
                Choose a strong new password of at least {MIN_PASSWORD_LENGTH} characters.
              </Text>

              <View style={styles.formGroup}>
                <Text style={styles.label}>New Password</Text>
                <View style={styles.passwordInputWrapper}>
                  <TextInput
                    style={styles.passwordInput}
                    placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                    placeholderTextColor={theme.colors.muted}
                    value={newPassword}
                    onChangeText={(val) => {
                      setNewPassword(val);
                      if (formError) setFormError(null);
                    }}
                    secureTextEntry={!showNewPassword}
                    autoCapitalize="none"
                    autoComplete="new-password"
                    editable={!isSubmitting}
                  />
                  <Pressable
                    style={styles.eyeButton}
                    onPress={() => setShowNewPassword((prev) => !prev)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={showNewPassword ? 'Hide new password' : 'Show new password'}>
                    <Ionicons
                      name={showNewPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={theme.colors.muted}
                    />
                  </Pressable>
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.label}>Confirm Password</Text>
                <View style={styles.passwordInputWrapper}>
                  <TextInput
                    style={styles.passwordInput}
                    placeholder="Re-enter your new password"
                    placeholderTextColor={theme.colors.muted}
                    value={confirmPassword}
                    onChangeText={(val) => {
                      setConfirmPassword(val);
                      if (formError) setFormError(null);
                    }}
                    secureTextEntry={!showConfirmPassword}
                    autoCapitalize="none"
                    autoComplete="new-password"
                    editable={!isSubmitting}
                    returnKeyType="done"
                    onSubmitEditing={handleUpdatePassword}
                  />
                  <Pressable
                    style={styles.eyeButton}
                    onPress={() => setShowConfirmPassword((prev) => !prev)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={
                      showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                    }>
                    <Ionicons
                      name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={theme.colors.muted}
                    />
                  </Pressable>
                </View>
              </View>

              {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  isSubmitting && styles.buttonDisabled,
                  pressed && styles.buttonPressed,
                ]}
                onPress={handleUpdatePassword}
                disabled={isSubmitting}>
                {isSubmitting ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.buttonText}>Update Password</Text>
                )}
              </Pressable>

              <Pressable
                style={styles.backWrapper}
                onPress={navigateToLogin}
                disabled={isSubmitting}>
                <Text style={styles.back}>Back to Login</Text>
              </Pressable>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  scrollContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  cardContainer: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 24,
    paddingVertical: 32,
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
    ...theme.shadows.cardElevated,
  },
  logoWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  accentBadge: {
    backgroundColor: theme.colors.yellowLight,
    borderColor: theme.colors.yellow,
    borderWidth: 1,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginTop: 10,
  },
  accentBadgeText: {
    color: theme.colors.yellowText,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  title: {
    color: theme.colors.text,
    fontSize: 25,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  subtitle: {
    color: theme.colors.muted,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 24,
    lineHeight: 20,
  },
  formGroup: {
    marginBottom: 16,
  },
  label: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
    letterSpacing: 0.1,
  },
  passwordInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    paddingLeft: 14,
    paddingRight: 10,
  },
  passwordInput: {
    flex: 1,
    paddingVertical: 12,
    color: theme.colors.text,
    fontSize: 15,
  },
  eyeButton: {
    padding: 6,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 10,
  },
  button: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    minHeight: 50,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    width: '100%',
    ...theme.shadows.primaryButton,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.99 }],
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  backWrapper: {
    alignSelf: 'center',
    marginTop: 18,
    paddingVertical: 4,
  },
  back: {
    color: theme.colors.muted,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
  },
  verifyingBox: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 10,
  },
  verifyingTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 6,
  },
  verifyingSub: {
    color: theme.colors.muted,
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
  },
  statusCardSuccess: {
    backgroundColor: theme.colors.successLight,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: theme.radius.lg,
    padding: 20,
    alignItems: 'center',
  },
  statusCardError: {
    backgroundColor: theme.colors.dangerLight,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: theme.radius.lg,
    padding: 20,
    alignItems: 'center',
  },
  statusIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  statusTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 6,
    textAlign: 'center',
  },
  statusBody: {
    color: theme.colors.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 16,
  },
});
