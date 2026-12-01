import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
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

import { customAlert } from '../components/custom-alert';
import { Card, Label, PrimaryButton, Screen } from '../components/ui';
import {
  changeUserPassword,
  MIN_PASSWORD_LENGTH,
  validateChangePasswordInput,
  type ChangePasswordValidationResult,
} from '../lib/change-password';
import { useAuth } from '../providers/auth-provider';
import { useAppTheme } from '../providers/theme-provider';

export default function ChangePasswordScreen() {
  const { theme } = useAppTheme();
  const { session, user, isLoading } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<ChangePasswordValidationResult['errors']>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isLoading && !session) {
    return <Redirect href="/login" />;
  }

  function clearFieldError(field: keyof ChangePasswordValidationResult['errors']) {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (submitError) setSubmitError(null);
    if (successMessage) setSuccessMessage(null);
  }

  async function handleSubmit() {
    setSubmitError(null);
    setSuccessMessage(null);

    const validation = validateChangePasswordInput({
      currentPassword,
      newPassword,
      confirmPassword,
    });

    if (!validation.isValid) {
      setFieldErrors(validation.errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    const result = await changeUserPassword({
      currentPassword,
      newPassword,
    });

    setIsSubmitting(false);

    if (!result.success) {
      const errorMsg = result.error || 'Failed to update password. Please try again.';
      if (result.field) {
        setFieldErrors((prev) => ({ ...prev, [result.field!]: errorMsg }));
      }
      setSubmitError(errorMsg);
      return;
    }

    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setFieldErrors({});
    setSuccessMessage('Password changed successfully.');

    customAlert.success('Success', 'Password changed successfully.', () => {
      router.back();
    });
  }

  return (
    <Screen>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}>
          {/* Header with Back Button */}
          <View style={styles.headerRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to Profile"
              onPress={() => router.back()}
              disabled={isSubmitting}
              style={({ pressed }) => [
                styles.backBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  ...theme.shadows.card,
                },
                pressed && { opacity: 0.75 },
              ]}>
              <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
            </Pressable>

            <View style={styles.headerText}>
              <Text style={[styles.headerTitle, { color: theme.colors.text }]}>
                Change Password
              </Text>
              <Text style={[styles.headerSubtitle, { color: theme.colors.muted }]}>
                Update your account password
              </Text>
            </View>
          </View>

          {/* Security Info Banner */}
          <Card style={styles.securityCard}>
            <View style={[styles.shieldCircle, { backgroundColor: theme.colors.primaryLight }]}>
              <Ionicons name="shield-checkmark-outline" size={22} color={theme.colors.primary} />
            </View>
            <View style={styles.securityText}>
              <Text style={[styles.securityTitle, { color: theme.colors.text }]}>
                Account Security
              </Text>
              <Text style={[styles.securitySub, { color: theme.colors.muted }]}>
                Signed in as {user?.email || 'your account'}. Use at least {MIN_PASSWORD_LENGTH}{' '}
                characters for your new password.
              </Text>
            </View>
          </Card>

          {/* Password Form Card */}
          <Card style={styles.formCard}>
            {/* Current Password */}
            <View style={styles.fieldGroup}>
              <Label>Current Password</Label>
              <View
                style={[
                  styles.inputWrapper,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: fieldErrors.currentPassword
                      ? theme.colors.danger
                      : theme.colors.border,
                  },
                ]}>
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color={theme.colors.muted}
                  style={styles.leadingIcon}
                />
                <TextInput
                  style={[styles.input, { color: theme.colors.text }]}
                  placeholder="Enter current password"
                  placeholderTextColor={theme.colors.muted}
                  value={currentPassword}
                  onChangeText={(val) => {
                    setCurrentPassword(val);
                    clearFieldError('currentPassword');
                  }}
                  secureTextEntry={!showCurrentPassword}
                  autoCapitalize="none"
                  autoComplete="current-password"
                  editable={!isSubmitting}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showCurrentPassword ? 'Hide current password' : 'Show current password'
                  }
                  onPress={() => setShowCurrentPassword((prev) => !prev)}
                  hitSlop={8}
                  style={styles.eyeButton}>
                  <Ionicons
                    name={showCurrentPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={theme.colors.muted}
                  />
                </Pressable>
              </View>
              {fieldErrors.currentPassword ? (
                <Text style={[styles.fieldErrorText, { color: theme.colors.danger }]}>
                  {fieldErrors.currentPassword}
                </Text>
              ) : null}
            </View>

            {/* New Password */}
            <View style={styles.fieldGroup}>
              <Label>New Password</Label>
              <View
                style={[
                  styles.inputWrapper,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: fieldErrors.newPassword
                      ? theme.colors.danger
                      : theme.colors.border,
                  },
                ]}>
                <Ionicons
                  name="key-outline"
                  size={18}
                  color={theme.colors.muted}
                  style={styles.leadingIcon}
                />
                <TextInput
                  style={[styles.input, { color: theme.colors.text }]}
                  placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                  placeholderTextColor={theme.colors.muted}
                  value={newPassword}
                  onChangeText={(val) => {
                    setNewPassword(val);
                    clearFieldError('newPassword');
                  }}
                  secureTextEntry={!showNewPassword}
                  autoCapitalize="none"
                  autoComplete="new-password"
                  editable={!isSubmitting}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showNewPassword ? 'Hide new password' : 'Show new password'}
                  onPress={() => setShowNewPassword((prev) => !prev)}
                  hitSlop={8}
                  style={styles.eyeButton}>
                  <Ionicons
                    name={showNewPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={theme.colors.muted}
                  />
                </Pressable>
              </View>
              {fieldErrors.newPassword ? (
                <Text style={[styles.fieldErrorText, { color: theme.colors.danger }]}>
                  {fieldErrors.newPassword}
                </Text>
              ) : null}
            </View>

            {/* Confirm New Password */}
            <View style={styles.fieldGroup}>
              <Label>Confirm New Password</Label>
              <View
                style={[
                  styles.inputWrapper,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: fieldErrors.confirmPassword
                      ? theme.colors.danger
                      : theme.colors.border,
                  },
                ]}>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={18}
                  color={theme.colors.muted}
                  style={styles.leadingIcon}
                />
                <TextInput
                  style={[styles.input, { color: theme.colors.text }]}
                  placeholder="Re-enter new password"
                  placeholderTextColor={theme.colors.muted}
                  value={confirmPassword}
                  onChangeText={(val) => {
                    setConfirmPassword(val);
                    clearFieldError('confirmPassword');
                  }}
                  secureTextEntry={!showConfirmPassword}
                  autoCapitalize="none"
                  autoComplete="new-password"
                  editable={!isSubmitting}
                  returnKeyType="done"
                  onSubmitEditing={handleSubmit}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showConfirmPassword ? 'Hide confirm new password' : 'Show confirm new password'
                  }
                  onPress={() => setShowConfirmPassword((prev) => !prev)}
                  hitSlop={8}
                  style={styles.eyeButton}>
                  <Ionicons
                    name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={theme.colors.muted}
                  />
                </Pressable>
              </View>
              {fieldErrors.confirmPassword ? (
                <Text style={[styles.fieldErrorText, { color: theme.colors.danger }]}>
                  {fieldErrors.confirmPassword}
                </Text>
              ) : null}
            </View>

            {/* General Error / Success Banners */}
            {submitError ? (
              <View
                style={[
                  styles.feedbackBanner,
                  {
                    backgroundColor: theme.colors.dangerLight,
                    borderColor: '#FECACA',
                  },
                ]}>
                <Ionicons name="alert-circle" size={18} color={theme.colors.danger} />
                <Text style={[styles.feedbackText, { color: theme.colors.danger }]}>
                  {submitError}
                </Text>
              </View>
            ) : null}

            {successMessage ? (
              <View
                style={[
                  styles.feedbackBanner,
                  {
                    backgroundColor: theme.colors.successLight,
                    borderColor: '#BBF7D0',
                  },
                ]}>
                <Ionicons name="checkmark-circle" size={18} color={theme.colors.success} />
                <Text style={[styles.feedbackText, { color: theme.colors.success }]}>
                  {successMessage}
                </Text>
              </View>
            ) : null}

            <PrimaryButton onPress={handleSubmit} disabled={isSubmitting}>
              {isSubmitting ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator color="#FFFFFF" size="small" />
                  <Text style={styles.submitText}>Updating Password…</Text>
                </View>
              ) : (
                <Text style={styles.submitText}>Update Password</Text>
              )}
            </PrimaryButton>
          </Card>

          <Pressable
            onPress={() => router.back()}
            disabled={isSubmitting}
            style={styles.cancelLinkWrapper}>
            <Text style={[styles.cancelLink, { color: theme.colors.muted }]}>Back to Profile</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 32,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 18,
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  securityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  shieldCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  securityText: {
    flex: 1,
  },
  securityTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 2,
  },
  securitySub: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  formCard: {
    marginBottom: 14,
  },
  fieldGroup: {
    marginBottom: 14,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 14,
    paddingLeft: 12,
    paddingRight: 8,
  },
  leadingIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 15,
  },
  eyeButton: {
    padding: 6,
  },
  fieldErrorText: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 5,
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  cancelLinkWrapper: {
    alignSelf: 'center',
    paddingVertical: 6,
  },
  cancelLink: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});
