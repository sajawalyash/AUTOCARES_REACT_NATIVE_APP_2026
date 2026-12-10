import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import {
  AndroidAudioContentType,
  AndroidAudioUsage,
  AndroidImportance,
  AndroidNotificationPriority,
  AndroidNotificationVisibility,
  deleteNotificationChannelAsync,
  getExpoPushTokenAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Linking, Platform } from 'react-native';

import { supabase } from './supabase';

/**
 * Versioned Android notification channel ID.
 * Migrated from 'autocares_mechanic_requests' so Android OS applies updated
 * HIGH/MAX importance, vibration, AudioAttributes, and custom WAV sound cleanly.
 */
export const AUTOCARES_NOTIFICATION_CHANNEL_ID = 'autocares_alerts_v2';
export const MECHANIC_REQUESTS_CHANNEL_ID = AUTOCARES_NOTIFICATION_CHANNEL_ID;
const LEGACY_CHANNEL_IDS = ['autocares_mechanic_requests'];

export type NotificationPermissionState = 'granted' | 'denied' | 'undetermined';

function isExpoGoRuntime(): boolean {
  return (
    Constants.appOwnership === 'expo' ||
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient
  );
}

/**
 * Configure notification behavior when the app is in the foreground.
 * Ensures heads-up banner alert, notification sound, and badge are enabled.
 */
setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
    priority: AndroidNotificationPriority.MAX,
  }),
});

let channelSetupPromise: Promise<void> | null = null;

/**
 * Configures the dedicated Android Notification Channel for AutoCares alerts.
 * Deletes any stale legacy channel and creates the versioned HIGH/MAX importance
 * channel with custom WAV sound, vibration, and proper Notification AudioAttributes.
 */
export async function setupNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (channelSetupPromise) return channelSetupPromise;

  channelSetupPromise = (async () => {
    const isExpoGo = isExpoGoRuntime();

    // Remove legacy channel so Android does not retain an older silent channel
    for (const legacyId of LEGACY_CHANNEL_IDS) {
      try {
        await deleteNotificationChannelAsync(legacyId);
      } catch {
        // Ignore if legacy channel does not exist
      }
    }

    const baseConfig = {
      name: 'AutoCares Service Alerts',
      description: 'Urgent alerts and sound notifications for roadside requests, acceptance, and status updates.',
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#38B8E8',
      enableLights: true,
      enableVibrate: true,
      showBadge: true,
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
      bypassDnd: false,
      audioAttributes: {
        usage: AndroidAudioUsage.NOTIFICATION,
        contentType: AndroidAudioContentType.SONIFICATION,
      },
    };

    // In standalone / prebuild / dev-client APKs, request_alert.wav exists in android/app/src/main/res/raw.
    // In Expo Go, custom raw audio assets do not exist, so fall back to the device default notification sound.
    if (!isExpoGo) {
      try {
        await setNotificationChannelAsync(AUTOCARES_NOTIFICATION_CHANNEL_ID, {
          ...baseConfig,
          sound: 'request_alert.wav',
        });
        return;
      } catch {
        // Fall through to system default notification sound if raw resource lookup fails
      }
    }

    try {
      await setNotificationChannelAsync(AUTOCARES_NOTIFICATION_CHANNEL_ID, {
        ...baseConfig,
        sound: 'default',
      });
    } catch (error) {
      console.warn('[PushNotifications] Failed to setup notification channel:', error);
    }
  })();

  try {
    await channelSetupPromise;
  } finally {
    channelSetupPromise = null;
  }
}

export const setupMechanicNotificationChannel = setupNotificationChannels;

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionState> {
  if (Platform.OS === 'web') return 'granted';
  try {
    const { status } = await getPermissionsAsync();
    if (status === 'granted') return 'granted';
    if (status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'undetermined';
  }
}

export async function openAppNotificationSettings(): Promise<void> {
  try {
    await Linking.openSettings();
  } catch (err) {
    console.warn('[PushNotifications] Could not open app settings:', err);
  }
}

/**
 * Triggers an immediate OS notification on the configured AutoCares channel so
 * foreground Supabase Realtime alerts play the proper notification sound while
 * respecting device Silent mode, Do Not Disturb, and volume controls.
 */
export async function presentLocalAlertNotification(input: {
  title: string;
  body: string;
  data?: Record<string, unknown> | null;
  notificationId?: string;
}): Promise<void> {
  if (Platform.OS === 'web') return;

  try {
    const { status } = await getPermissionsAsync();
    if (status !== 'granted') return;

    await setupNotificationChannels();
    const isExpoGo = isExpoGoRuntime();

    await scheduleNotificationAsync({
      content: {
        title: input.title,
        body: input.body,
        data: {
          ...(input.data ?? {}),
          ...(input.notificationId ? { notificationId: input.notificationId } : {}),
          channelId: AUTOCARES_NOTIFICATION_CHANNEL_ID,
        },
        sound: isExpoGo ? 'default' : 'request_alert.wav',
        priority: AndroidNotificationPriority.MAX,
        vibrate: [0, 250, 250, 250],
        color: '#38B8E8',
      },
      trigger:
        Platform.OS === 'android'
          ? { channelId: AUTOCARES_NOTIFICATION_CHANNEL_ID }
          : null,
    });
  } catch (err) {
    console.warn('[PushNotifications] Failed to present local notification sound:', err);
  }
}

/**
 * Requests notification permissions and registers the push token in Supabase.
 * Supports Android 13+ POST_NOTIFICATIONS permission.
 */
export async function registerForPushNotificationsAsync(userId: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return null;
  }

  try {
    // 1. Ensure notification channel exists on Android
    await setupNotificationChannels();

    // 2. Check and request OS notification permissions (including Android 13+ POST_NOTIFICATIONS)
    const { status: existingStatus } = await getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      });
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.warn('[PushNotifications] Permission not granted for push notifications.');
      return null;
    }

    // 3. In Expo Go on Android (SDK 53+), remote push tokens are unavailable.
    // Development builds and standalone APKs receive remote push tokens normally.
    if (isExpoGoRuntime()) {
      return null;
    }

    // 4. Obtain EAS / Expo Project ID
    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId ??
      'a534a5e7-a25a-42f6-8b92-2322ec38c40f';

    // 5. Get the Expo Push Token
    const tokenResponse = await getExpoPushTokenAsync({
      projectId,
    });
    const pushToken = tokenResponse.data;

    if (!pushToken) {
      console.warn('[PushNotifications] Failed to get Expo push token.');
      return null;
    }

    // 6. Store/upsert push token into Supabase for this user
    const deviceName = Device.modelName ?? `${Platform.OS} device`;
    const { error: dbError } = await supabase.from('user_push_tokens').upsert(
      {
        user_id: userId,
        push_token: pushToken,
        platform: Platform.OS,
        device_name: deviceName,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,push_token' }
    );

    if (dbError) {
      console.warn('[PushNotifications] Error saving push token to database:', dbError.message);
    }

    return pushToken;
  } catch (err) {
    console.warn('[PushNotifications] Error registering for push notifications:', err);
    return null;
  }
}

/**
 * Removes user push token from Supabase upon logout.
 */
export async function unregisterPushToken(userId: string): Promise<void> {
  if (Platform.OS === 'web') return;

  try {
    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId ??
      'a534a5e7-a25a-42f6-8b92-2322ec38c40f';

    const tokenResponse = await getExpoPushTokenAsync({ projectId }).catch(() => null);
    if (!tokenResponse?.data) return;

    await supabase
      .from('user_push_tokens')
      .delete()
      .match({ user_id: userId, push_token: tokenResponse.data });
  } catch (err) {
    console.warn('[PushNotifications] Error unregistering push token:', err);
  }
}

export type DispatchUserPushParams = {
  recipientId: string;
  title: string;
  body: string;
  requestId?: string;
  customerId?: string;
  mechanicId?: string;
  vehicleType?: string | null;
  problemType?: string | null;
  distanceKm?: number | null;
  customerName?: string | null;
  isSos?: boolean;
  data?: Record<string, unknown>;
};

/**
 * Dispatches a high-priority remote push notification with channel and custom sound
 * configuration to any recipient (mechanic or customer) so alerts ring in background
 * and closed-app states.
 */
export async function dispatchUserPushNotification(
  params: DispatchUserPushParams
): Promise<{ success: boolean; error?: string }> {
  const {
    recipientId,
    title,
    body,
    requestId,
    customerId,
    mechanicId,
    vehicleType,
    problemType,
    distanceKm,
    customerName,
    isSos,
    data: extraData,
  } = params;

  if (!recipientId) {
    return { success: false, error: 'Missing recipientId.' };
  }

  // 1. Attempt secure dispatch via Supabase Edge Function
  try {
    const { data, error } = await supabase.functions.invoke('notify-request', {
      body: {
        recipientId,
        mechanicId: mechanicId ?? recipientId,
        requestId,
        customerId,
        customerName,
        vehicleType,
        problemType,
        distanceKm,
        title,
        body,
        isSos,
        data: extraData,
      },
    });

    if (!error && data?.success) {
      return { success: true };
    }
  } catch {
    // Edge function invocation failed or unhosted; fallback to direct Expo Push API
  }

  // 2. Fallback: Query recipient push tokens and post directly to Expo Push API
  try {
    const { data: tokens, error: tokensError } = await supabase
      .from('user_push_tokens')
      .select('push_token')
      .eq('user_id', recipientId);

    if (tokensError || !tokens || tokens.length === 0) {
      return { success: false, error: 'No push tokens registered for recipient.' };
    }

    const messages = tokens.map((t) => ({
      to: t.push_token,
      sound: 'request_alert.wav',
      title,
      body,
      channelId: AUTOCARES_NOTIFICATION_CHANNEL_ID,
      priority: 'high',
      _displayInForeground: true,
      data: {
        ...(extraData ?? {}),
        requestId,
        customerId,
        vehicleType,
        problemType,
        isSos: !!isSos,
        channelId: AUTOCARES_NOTIFICATION_CHANNEL_ID,
      },
    }));

    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });

    if (!response.ok) {
      const errText = await response.text();
      return { success: false, error: errText };
    }

    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, error: message };
  }
}

export type DispatchNotificationParams = {
  requestId: string;
  mechanicId: string;
  customerId: string;
  customerName?: string | null;
  vehicleType?: string | null;
  problemType?: string | null;
  distanceKm?: number | null;
  description?: string | null;
  isSos?: boolean;
};

/**
 * Dispatches a push notification to the assigned mechanic.
 */
export async function dispatchMechanicNotification(
  params: DispatchNotificationParams
): Promise<{ success: boolean; error?: string }> {
  const {
    requestId,
    mechanicId,
    customerId,
    customerName,
    vehicleType,
    problemType,
    distanceKm,
    description,
    isSos,
  } = params;

  const defaultTitle = isSos
    ? '🚨 Emergency SOS Assistance Request!'
    : '🚗 New Assistance Request!';

  const distancePart =
    typeof distanceKm === 'number'
      ? distanceKm < 1
        ? ` · ${Math.round(distanceKm * 1000)} m away`
        : ` · ${distanceKm.toFixed(1)} km away`
      : '';

  const defaultBody = customerName
    ? `${customerName} needs ${vehicleType || 'vehicle'} assistance${distancePart}${
        description ? ` (${description.slice(0, 40)})` : ''
      }`
    : `A customer nearby needs your help${distancePart}. Tap to view request.`;

  return dispatchUserPushNotification({
    recipientId: mechanicId,
    mechanicId,
    requestId,
    customerId,
    customerName,
    vehicleType,
    problemType,
    distanceKm,
    title: defaultTitle,
    body: defaultBody,
    isSos,
  });
}
