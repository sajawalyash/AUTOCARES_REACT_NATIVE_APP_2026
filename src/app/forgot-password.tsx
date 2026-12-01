import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { useState } from 'react';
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
import { getResetPasswordRedirectUrl, isValidEmail } from '../lib/auth-recovery';
import { replace } from '../lib/nav';
import { supabase } from '../lib/supabase';

export default function ForgotPasswordScreen() {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [requestSent, setRequestSent] = useState(false);

  async function handleSendResetLink() {
    const trimmed = email.trim();
    setErrorText(null);

    if (!trimmed) {
      const msg = 'Please enter your email address.';
      setErrorText(msg);
      customAlert.warning('Missing email', msg);
      return;
    }

    if (!isValidEmail(trimmed)) {
      const msg = 'Please enter a valid email address.';
      setErrorText(msg);
      customAlert.warning('Invalid email', msg);
      return;
    }

    setIsSubmitting(true);
    try {
      const redirectTo = getResetPasswordRedirectUrl();
      const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo,
      });

      if (error) {
        const lower = (error.message || '').toLowerCase();
        if (lower.includes('rate limit') || lower.includes('too many') || error.status === 429) {
          const msg = 'Too many reset requests. Please wait a minute and try again.';
          setErrorText(msg);
          customAlert.warning('Please wait', msg);
          return;
        }
        if (lower.includes('network') || lower.includes('fetch')) {
          const msg = 'Network error. Please check your internet connection and try again.';
          setErrorText(msg);
          customAlert.error('Connection issue', msg);
          return;
        }
      }

      // Never reveal whether an email exists in the database
      setRequestSent(true);
    } catch {
      const msg = 'Unable to send reset link right now. Please check your connection and try again.';
      setErrorText(msg);
      customAlert.error('Request failed', msg);
    } finally {
      setIsSubmitting(false);
    }
  }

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
              <Text style={styles.accentBadgeText}>ACCOUNT RECOVERY</Text>
            </View>
          </View>

          <Text style={styles.title}>Forgot Password?</Text>
          <Text style={styles.subtitle}>
            Enter your email address and we will send you a secure link to reset your password.
          </Text>

          {requestSent ? (
            <View style={styles.successBox}>
              <View style={styles.successIconWrap}>
                <Ionicons name="mail-outline" size={26} color={theme.colors.success} />
              </View>
              <Text style={styles.successTitle}>Check your email</Text>
              <Text style={styles.successMessage}>
                If an account exists for <Text style={styles.successEmail}>{email.trim()}</Text>, a
                password reset link has been sent. Check your inbox and spam folder.
              </Text>

              <Pressable
                style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
                onPress={() => replace('/login')}>
                <Text style={styles.buttonText}>Back to Login</Text>
              </Pressable>

              <Pressable
                style={styles.resendWrapper}
                onPress={() => {
                  setRequestSent(false);
                  setErrorText(null);
                }}>
                <Text style={styles.link}>Use a different email</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.formGroup}>
                <Text style={styles.label}>Email address</Text>
                <TextInput
                  style={[styles.input, errorText ? styles.inputError : null]}
                  placeholder="you@example.com"
                  placeholderTextColor={theme.colors.muted}
                  value={email}
                  onChangeText={(val) => {
                    setEmail(val);
                    if (errorText) setErrorText(null);
                  }}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  editable={!isSubmitting}
                  returnKeyType="send"
                  onSubmitEditing={handleSendResetLink}
                />
                {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  isSubmitting && styles.buttonDisabled,
                  pressed && styles.buttonPressed,
                ]}
                onPress={handleSendResetLink}
                disabled={isSubmitting}>
                {isSubmitting ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.buttonText}>Send Reset Link</Text>
                )}
              </Pressable>

              <View style={styles.footerRow}>
                <Text style={styles.bottomText}>Remembered your password? </Text>
                <Link href="/login" replace asChild>
                  <Pressable disabled={isSubmitting}>
                    <Text style={styles.link}>Back to Login</Text>
                  </Pressable>
                </Link>
              </View>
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
    fontSize: 26,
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
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: theme.colors.text,
    fontSize: 15,
  },
  inputError: {
    borderColor: theme.colors.danger,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 6,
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
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 22,
  },
  bottomText: {
    color: theme.colors.muted,
    fontSize: 14,
  },
  link: {
    color: theme.colors.primaryDark,
    fontWeight: '800',
    fontSize: 14,
  },
  successBox: {
    backgroundColor: theme.colors.successLight,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: theme.radius.lg,
    padding: 20,
    alignItems: 'center',
  },
  successIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  successTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 6,
  },
  successMessage: {
    color: theme.colors.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 16,
  },
  successEmail: {
    color: theme.colors.text,
    fontWeight: '700',
  },
  resendWrapper: {
    marginTop: 14,
    paddingVertical: 4,
  },
});
