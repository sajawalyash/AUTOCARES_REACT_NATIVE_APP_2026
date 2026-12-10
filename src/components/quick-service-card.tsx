import { Ionicons } from '@expo/vector-icons';
import type { Href } from 'expo-router';
import React, { useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type ImageSourcePropType,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

export type QuickServiceItem = {
  id: string;
  href: Href;
  iconSource: ImageSourcePropType;
  title: string;
  desc: string;
  backgroundColor: string;
  borderColor?: string;
  pressedBorderColor?: string;
  arrowColor?: string;
};

export type QuickServiceCardProps = Omit<PressableProps, 'style'> & {
  item: QuickServiceItem;
  illustrationSize: number;
  cardPadding: number;
  minHeight: number;
  isSmallScreen?: boolean;
  reduceMotion: boolean;
  style?: StyleProp<ViewStyle>;
};

const DEFAULT_BORDER = '#E8E5F5';
const DEFAULT_PRESSED_BORDER = '#C7D2FE';
const DEFAULT_ARROW_COLOR = '#94A3B8';

export default function QuickServiceCard({
  item,
  illustrationSize,
  cardPadding,
  minHeight,
  isSmallScreen = false,
  reduceMotion,
  style,
  onPressIn,
  onPressOut,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole,
  ...rest
}: QuickServiceCardProps) {
  const [pressAnim] = useState(() => new Animated.Value(0));
  const [isPressed, setIsPressed] = useState(false);

  const restBorder = item.borderColor ?? DEFAULT_BORDER;
  const activeBorder = item.pressedBorderColor ?? DEFAULT_PRESSED_BORDER;
  const arrowColor = item.arrowColor ?? DEFAULT_ARROW_COLOR;

  const scale = reduceMotion
    ? 1
    : pressAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 0.972],
      });

  const animatedBorderColor = pressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [restBorder, activeBorder],
  });

  const animatedShadowOpacity = pressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.06, 0.12],
  });

  const animatedOpacity = pressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.95],
  });

  function handlePressIn(event: GestureResponderEvent) {
    setIsPressed(true);
    Animated.timing(pressAnim, {
      toValue: 1,
      duration: reduceMotion ? 0 : 140,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();
    onPressIn?.(event);
  }

  function handlePressOut(event: GestureResponderEvent) {
    setIsPressed(false);
    Animated.timing(pressAnim, {
      toValue: 0,
      duration: reduceMotion ? 0 : 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();
    onPressOut?.(event);
  }

  const titleFontSize = isSmallScreen ? 14 : 15;
  const titleLineHeight = isSmallScreen ? 18 : 20;
  const descFontSize = isSmallScreen ? 11.5 : 12;
  const descLineHeight = isSmallScreen ? 16 : 17;

  return (
    <Animated.View
      style={[
        styles.cardOuter,
        {
          minHeight,
          backgroundColor: item.backgroundColor,
          borderColor: animatedBorderColor,
          shadowOpacity: animatedShadowOpacity,
          elevation: isPressed ? 5 : 2,
          opacity: animatedOpacity,
          transform: [{ scale }],
        },
        style,
      ]}>
      <Pressable
        {...rest}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole={accessibilityRole ?? 'button'}
        accessibilityLabel={accessibilityLabel ?? item.title}
        accessibilityHint={accessibilityHint ?? item.desc}
        style={[styles.cardPressable, { padding: cardPadding }]}>
        <View style={styles.illustrationSlot}>
          <Image
            source={item.iconSource}
            style={{ width: illustrationSize, height: illustrationSize }}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
          />
        </View>

        <View style={styles.textBlock}>
          <View style={styles.titleRow}>
            <Text
              style={[
                styles.title,
                { fontSize: titleFontSize, lineHeight: titleLineHeight },
              ]}
              numberOfLines={2}>
              {item.title}
            </Text>
            <Ionicons
              name="arrow-forward"
              size={16}
              color={arrowColor}
              style={styles.arrowIcon}
            />
          </View>
          <Text
            style={[
              styles.desc,
              { fontSize: descFontSize, lineHeight: descLineHeight },
            ]}
            numberOfLines={3}>
            {item.desc}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cardOuter: {
    borderRadius: 20,
    borderWidth: 1,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 10,
  },
  cardPressable: {
    flex: 1,
    borderRadius: 20,
    justifyContent: 'space-between',
  },
  illustrationSlot: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
    justifyContent: 'center',
    marginBottom: 10,
  },
  textBlock: {
    width: '100%',
    justifyContent: 'flex-end',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 5,
  },
  title: {
    flexShrink: 1,
    color: '#0F172A',
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  arrowIcon: {
    marginTop: 1,
  },
  desc: {
    marginTop: 5,
    color: '#64748B',
    fontWeight: '400',
  },
});
