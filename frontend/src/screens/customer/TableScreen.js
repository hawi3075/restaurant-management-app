import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../i18n';
import LanguageButton from '../../components/LanguageButton';
import { useHeaderSpace } from '../../components/PhoneFrame';
import { BACKEND_URL } from '../../api/backend';
import { getScan, updateScan } from '../../utils/table';

const request = async (path, method = 'GET', body) => {
  const response = await fetch(`${BACKEND_URL}/api/calls${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.message), { fromServer: Boolean(data.message) });
  return data.call;
};
const reason = (error) => (error.fromServer ? error.message : 'No connection. Please try again.');

// Opened by the QR code on a table. Scanning it calls a waiter.
export default function TableScreen({ navigation }) {
  const [scan, setScan] = useState(undefined); // undefined = still loading, null = nothing scanned
  const [call, setCall] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const top = useHeaderSpace(24);

  const callWaiter = useCallback(async ({ table, code }) => {
    setBusy(true);
    setError('');
    try {
      const started = await request('', 'POST', { table, code });
      setCall(started);
      await updateScan({ isNew: false, callId: started.id });
    } catch (problem) {
      setError(reason(problem));
    }
    setBusy(false);
  }, []);

  useEffect(() => {
    (async () => {
      const saved = await getScan();
      setScan(saved);
      if (saved?.isNew) callWaiter(saved);
      else if (saved?.callId) request(`/${saved.callId}`).then(setCall).catch(() => {});
    })();
  }, [callWaiter]);

  const waiting = call?.status === 'Waiting';
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => request(`/${call.id}`).then(setCall).catch(() => {}), 4000);
    return () => clearInterval(timer);
  }, [waiting, call?.id]);

  const cancel = async () => {
    setBusy(true);
    try {
      setCall(await request(`/${call.id}/cancel`, 'PUT', { table: scan.table, code: scan.code }));
      setError('');
    } catch (problem) {
      setError(reason(problem));
    }
    setBusy(false);
  };

  const accepted = call?.status === 'Accepted';
  let icon = 'restaurant-outline';
  let title = 'Do you need a waiter?';
  let message = 'Press the button and a waiter will come to you.';
  if (scan === null) {
    icon = 'qr-code-outline';
    title = 'Scan the code on your table';
    message = 'Use your phone camera to scan the QR code on your table.';
  } else if (waiting) {
    icon = 'notifications';
    title = 'We are calling a waiter';
    message = call.late ? 'Sorry for the wait. We have told the manager.' : 'Please stay at your table. Someone will answer soon.';
  } else if (accepted) {
    icon = 'checkmark-circle';
    title = `${call.answeredByName} is coming`;
    message = 'Your call was answered. Please wait at your table.';
  }

  return (
    <View className="flex-1 bg-[#F8F9FC] items-center">
      <View className="w-full max-w-[440px] flex-1">
        <ScrollView showsVerticalScrollIndicator={false} contentContainerClassName="px-5 pb-8 flex-grow">
          <View className="flex-row justify-between items-center" style={{ paddingTop: top }}>
            <Image source={require('../../../assets/logo.png')} style={{ width: 110, height: 48 }} resizeMode="contain" />
            <LanguageButton />
          </View>

          <View className="flex-1 justify-center py-8">
            <View className="bg-white border border-[#EAE3DE] rounded-3xl p-6 items-center shadow-xs">
              {scan ? <Text className="text-3xl font-black text-[#B8520B] mb-5">{`Table ${scan.table}`}</Text> : null}
              <View className="w-20 h-20 rounded-full items-center justify-center bg-[#FEF7F3] border border-[#E8CDBB] mb-4">
                {scan === undefined || busy ? <ActivityIndicator size="large" color="#B8520B" /> : <Ionicons name={icon} size={38} color="#B8520B" />}
              </View>
              {scan !== undefined ? (
                <>
                  <Text className="text-xl font-black text-[#1F130D] text-center">{title}</Text>
                  <Text className="text-sm text-gray-500 text-center mt-2">{message}</Text>
                </>
              ) : null}
              {error ? <Text className="text-sm font-bold text-red-500 text-center mt-4">{error}</Text> : null}

              {scan && !waiting ? (
                <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => callWaiter(scan)} className={`w-full rounded-2xl py-4 items-center mt-6 bg-[#B8520B] ${busy ? 'opacity-60' : ''}`}>
                  <Text className="text-base font-black text-white">{accepted ? 'Call again' : 'Call the waiter'}</Text>
                </TouchableOpacity>
              ) : null}
              {waiting ? (
                <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={cancel} className="w-full rounded-2xl py-4 items-center mt-6 border border-[#E8CDBB] bg-[#FEF7F3]">
                  <Text className="text-sm font-black text-[#B8520B]">I don't need a waiter</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('MenuScreen')} className="py-3 mt-3 items-center">
                <Text className="text-sm font-black text-[#B8520B] underline">See the menu</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}
