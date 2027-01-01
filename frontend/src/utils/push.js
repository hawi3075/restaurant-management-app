import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BACKEND_URL } from '../api/backend';

// Alerts that reach a waiter's locked phone. The website uses push.web.js.
const CHANNEL = 'waiter-calls'; // Same name as in backend/utils/push.js
const KEY = 'pushToken';

// Expo Go on Android has no push alerts and complains when this is loaded
const supported = Device.isDevice && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
const Notifications = supported ? require('expo-notifications') : null;

Notifications?.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

const send = async (method, pushToken, token) => {
  const response = await fetch(`${BACKEND_URL}/api/calls/phone`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ pushToken }),
  });
  if (!response.ok) throw new Error(`The server answered ${response.status}`);
};

// Returns 'on', 'off' (the waiter did not allow alerts), 'failed' or 'unsupported'
export const turnOnAlerts = async () => {
  if (!Notifications) return 'unsupported';
  try {
    if (Platform.OS === 'android') {
      // Android only asks for permission after a channel exists
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Waiter calls',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 500, 250, 500, 250, 500],
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
    }
    let { granted, canAskAgain } = await Notifications.getPermissionsAsync();
    if (!granted && canAskAgain) ({ granted } = await Notifications.requestPermissionsAsync());
    if (!granted) return 'off';

    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    const { data: pushToken } = await Notifications.getExpoPushTokenAsync({ projectId });
    await send('PUT', pushToken, await AsyncStorage.getItem('token'));
    await AsyncStorage.setItem(KEY, pushToken);
    return 'on';
  } catch (error) {
    console.warn('Phone alerts:', error.message);
    return 'failed';
  }
};

// On sign-out: this phone must stop getting the waiter's alerts
export const turnOffAlerts = async (token) => {
  try {
    const pushToken = await AsyncStorage.getItem(KEY);
    if (!pushToken) return;
    await AsyncStorage.removeItem(KEY);
    await send('DELETE', pushToken, token);
  } catch (error) {
    console.warn('Phone alerts:', error.message);
  }
};

// Every call was answered, so old alerts leave the lock screen
export const clearAlerts = () => { Notifications?.dismissAllNotificationsAsync().catch(() => {}); };
