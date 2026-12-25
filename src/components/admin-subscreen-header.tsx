import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '../providers/theme-provider';

interface AdminSubscreenHeaderProps {
  title: string;
  subtitle?: string;
  rightAction?: ReactNode;
  backLabel?: string;
  onBack?: () => void;
}

export default function AdminSubscreenHeader({
  title,
  subtitle,
  rightAction,
  backLabel = 'Tools',
  onBack,
}: AdminSubscreenHeaderProps) {
  const { theme: appTheme } = useAppTheme();

  function handleBack() {
    if (onBack) {
      onBack();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(admin)/(tabs)/tools');
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <Pressable
          onPress={handleBack}
          style={({ pressed }) => [
            styles.backButton,
            {
              backgroundColor: appTheme.colors.surface,
              borderColor: appTheme.colors.border,
              ...appTheme.shadows.card,
            },
            pressed && styles.pressed,
          ]}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Back to ${backLabel}`}>
          <Ionicons name="arrow-back" size={18} color={appTheme.colors.primary} />
          <Text style={[styles.backText, { color: appTheme.colors.text }]}>{backLabel}</Text>
        </Pressable>

        {rightAction ? <View style={styles.rightAction}>{rightAction}</View> : null}
      </View>

      <Text style={[styles.title, { color: appTheme.colors.text }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.subtitle, { color: appTheme.colors.muted }]}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 8,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'flex-start',
    gap: 5,
  },
  pressed: {
    opacity: 0.75,
  },
  backText: {
    fontSize: 13,
    fontWeight: '700',
  },
  rightAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.4,
    lineHeight: 28,
    marginBottom: 3,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 19,
  },
});
