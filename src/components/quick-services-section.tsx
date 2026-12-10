import { Link } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { theme } from '../constants/autocares-theme';
import QuickServiceCard, { type QuickServiceItem } from './quick-service-card';

export const QUICK_SERVICES: QuickServiceItem[] = [
  {
    id: 'request-help',
    href: '/(customer)/request',
    iconSource: require('../../assets/images/quick-services/request-help.png'),
    title: 'Request Help',
    desc: 'Instant roadside repair',
    backgroundColor: '#F1F0FC',
    borderColor: '#E8E5F5',
    pressedBorderColor: '#C4B5FD',
    arrowColor: '#94A3B8',
  },
  {
    id: 'find-mechanics',
    href: '/(customer)/(tabs)/mechanics',
    iconSource: require('../../assets/images/quick-services/find-mechanics.png'),
    title: 'Find Mechanics',
    desc: 'Live GPS & nearby shops',
    backgroundColor: '#EEF3FF',
    borderColor: '#E8E5F5',
    pressedBorderColor: '#93C5FD',
    arrowColor: '#94A3B8',
  },
  {
    id: 'ai-assistant',
    href: '/(customer)/(tabs)/ai-help',
    iconSource: require('../../assets/images/quick-services/ai-assistant.png'),
    title: 'AI Assistant',
    desc: 'Symptom & engine troubleshooting',
    backgroundColor: '#FFF7E8',
    borderColor: '#E8E5F5',
    pressedBorderColor: '#FCD34D',
    arrowColor: '#94A3B8',
  },
  {
    id: 'obd-diagnostics',
    href: '/(customer)/obd-ii',
    iconSource: require('../../assets/images/quick-services/obd-diagnostics.png'),
    title: 'OBD-II Diagnostics',
    desc: 'Monitor your vehicle health and engine data',
    backgroundColor: '#EFF8FF',
    borderColor: '#E8E5F5',
    pressedBorderColor: '#7DD3FC',
    arrowColor: '#94A3B8',
  },
  {
    id: 'my-vehicles',
    href: '/(customer)/vehicles',
    iconSource: require('../../assets/images/quick-services/my-vehicles.png'),
    title: 'My Vehicles',
    desc: 'Garage & maintenance',
    backgroundColor: '#F0F2FF',
    borderColor: '#E8E5F5',
    pressedBorderColor: '#A5B4FC',
    arrowColor: '#94A3B8',
  },
  {
    id: 'emergency-sos',
    href: '/(customer)/sos',
    iconSource: require('../../assets/images/quick-services/emergency-sos.png'),
    title: 'Emergency SOS',
    desc: 'Urgent roadside assistance',
    backgroundColor: '#FFF0F0',
    borderColor: '#F5D6D6',
    pressedBorderColor: '#FCA5A5',
    arrowColor: '#DC2626',
  },
];

const HORIZONTAL_PADDING = 32; // Matches CustomerHome content paddingHorizontal (16 * 2)
const GRID_GAP = 12;

export default function QuickServicesSection() {
  const { width: screenWidth } = useWindowDimensions();
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduceMotion(enabled);
    });

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  const isSmallScreen = screenWidth < 360;
  const isLargeScreen = screenWidth >= 420;
  const effectiveWidth = Math.min(screenWidth, theme.layout.maxContentWidth);
  const cardWidth = Math.floor((effectiveWidth - HORIZONTAL_PADDING - GRID_GAP) / 2);
  const cardPadding = isSmallScreen ? 12 : 15;
  const illustrationSize = isSmallScreen ? 66 : isLargeScreen ? 84 : 76;
  const cardMinHeight = isSmallScreen ? 170 : isLargeScreen ? 192 : 180;

  const rows: QuickServiceItem[][] = [];
  for (let i = 0; i < QUICK_SERVICES.length; i += 2) {
    rows.push(QUICK_SERVICES.slice(i, i + 2));
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.title, isSmallScreen && styles.titleSmall]}>Quick Services</Text>
        <Text style={styles.subtitle}>Roadside repair, live diagnostics &amp; garage</Text>
      </View>

      <View style={styles.grid}>
        {rows.map((row, rowIndex) => (
          <View key={`row-${rowIndex}`} style={styles.row}>
            {row.map((item) => (
              <Link key={item.id} href={item.href} asChild>
                <QuickServiceCard
                  item={item}
                  illustrationSize={illustrationSize}
                  cardPadding={cardPadding}
                  minHeight={cardMinHeight}
                  isSmallScreen={isSmallScreen}
                  reduceMotion={reduceMotion}
                  style={{ width: cardWidth }}
                />
              </Link>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 10,
  },
  header: {
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  title: {
    color: '#0F172A',
    fontSize: 23,
    fontWeight: '700',
    letterSpacing: -0.3,
    lineHeight: 28,
  },
  titleSmall: {
    fontSize: 22,
    lineHeight: 26,
  },
  subtitle: {
    marginTop: 6,
    color: '#64748B',
    fontSize: 14,
    fontWeight: '400',
    lineHeight: 20,
  },
  grid: {
    gap: GRID_GAP,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    gap: GRID_GAP,
  },
});
