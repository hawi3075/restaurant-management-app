import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import io from 'socket.io-client';
import { Text } from '../i18n';
import { BACKEND_URL } from '../api/backend';
import { authHeaders } from '../api/auth';
import { alertStaff } from '../utils/alertSound';
import { askFirst } from '../utils/dialog';
import { clearAlerts, turnOnAlerts } from '../utils/push';
import { useHeaderSpace } from './PhoneFrame';

const SHOWN = 3;

// Tables that scanned their QR code. Stays above every waiter page until someone answers.
export default function WaiterCalls() {
  const [calls, setCalls] = useState([]);
  const [phoneAlerts, setPhoneAlerts] = useState('');
  const known = useRef(new Set());
  const top = useHeaderSpace(12);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/calls`, { headers: await authHeaders() });
      if (!response.ok) return;
      const { calls: waiting } = await response.json();
      if (waiting.some((call) => !known.current.has(call.id))) alertStaff();
      known.current = new Set(waiting.map((call) => call.id));
      setCalls(waiting);
      if (!waiting.length) clearAlerts();
    } catch (error) {
      console.error('Waiter calls error:', error);
    }
  }, []);

  useEffect(() => {
    load();
    const socket = io(BACKEND_URL, {
      auth: (send) => AsyncStorage.getItem('token').then((token) => send({ token })),
    });
    ['connect', 'waiter_called', 'waiter_call_closed'].forEach((event) => socket.on(event, load));
    // Also keeps the waiting time right, and works when the live connection drops
    const timer = setInterval(load, 15000);
    return () => { clearInterval(timer); socket.disconnect(); };
  }, [load]);

  // Alerts for when the phone is locked. Checked again when the waiter comes back to the app
  useEffect(() => {
    let latest = '';
    const check = () => turnOnAlerts().then((result) => { latest = result; setPhoneAlerts(result); });
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      load();
      if (latest === 'off' || latest === 'failed') check();
    });
    return () => subscription.remove();
  }, [load]);

  const accept = (call) => askFirst(`Are you going to Table ${call.tableNumber}?`, async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/calls/${call.id}/accept`, { method: 'PUT', headers: await authHeaders() });
      const data = await response.json();
      if (!response.ok) Alert.alert('Waiter call', data.message);
    } catch {
      Alert.alert('Waiter call', 'No connection. Please try again.');
    }
    load();
  });

  const alertsOff = phoneAlerts === 'off' || phoneAlerts === 'failed';
  const fixAlerts = () => (phoneAlerts === 'off' ? Linking.openSettings() : turnOnAlerts().then(setPhoneAlerts));

  if (!calls.length && !alertsOff) return null;
  return (
    <View className="bg-[#1F130D] items-center px-4 pb-3" style={{ paddingTop: top }}>
      <View className="w-full max-w-[440px]">
        {calls.slice(0, SHOWN).map((call) => (
          <View key={call.id} className="flex-row items-center bg-[#FEF7F3] border border-[#E8CDBB] rounded-2xl px-3 py-2.5 mb-1.5">
            <Ionicons name="notifications" size={20} color="#B8520B" style={{ marginRight: 10 }} />
            <View className="flex-1 pr-2">
              <Text className="text-sm font-black text-[#1F130D]">{`Table ${call.tableNumber} is calling`}</Text>
              <Text className={`text-[11px] font-semibold ${call.late ? 'text-red-600' : 'text-gray-500'}`}>
                {call.late ? 'The admin was told. Please hurry!' : call.waitingSeconds < 60 ? 'Just now' : `Waiting ${Math.floor(call.waitingSeconds / 60)} min`}
              </Text>
            </View>
            <TouchableOpacity accessibilityRole="button" onPress={() => accept(call)} className="bg-[#B8520B] rounded-xl px-4 py-2.5">
              <Text className="text-xs font-black text-white">I'm coming</Text>
            </TouchableOpacity>
          </View>
        ))}
        {alertsOff ? (
          <TouchableOpacity accessibilityRole="button" onPress={fixAlerts} className="flex-row items-center py-1">
            <Ionicons name="notifications-off" size={16} color="#F97316" style={{ marginRight: 8 }} />
            <Text className="flex-1 text-[11px] font-bold text-white">
              {phoneAlerts === 'off' ? 'Alerts are off. Tap here and allow notifications.' : 'Alerts do not work when this phone is locked. Tap to try again.'}
            </Text>
          </TouchableOpacity>
        ) : null}
        {calls.length > SHOWN ? <Text className="text-[11px] font-bold text-white text-center">{`${calls.length - SHOWN} more tables are calling`}</Text> : null}
      </View>
    </View>
  );
}
