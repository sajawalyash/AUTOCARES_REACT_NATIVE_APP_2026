import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '../providers/theme-provider';

export function ChangePasswordMenuItem() {
  const { theme } = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Change Password"
      accessibilityHint="Update your account password"
      onPress={() => router.push('/change-password' as Href)}
      style={({ pressed }) => [
        styles.container,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          ...theme.shadows.card,
        },
        pressed && { backgroundColor: theme.colors.surfaceSubtle },
      ]}>
      <View style={[styles.iconBox, { backgroundColor: theme.colors.primaryLight }]}>
        <Ionicons name="key-outline" size={18} color={theme.colors.primary} />
      </View>

      <View style={styles.textBlock}>
        <Text style={[styles.title, { color: theme.colors.text }]}>Change Password</Text>
        <Text style={[styles.subtitle, { color: theme.colors.muted }]}>
          Update your account password
        </Text>
      </View>

      <Ionicons name="chevron-forward" size={18} color={theme.colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
    gap: 12,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBlock: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
});
