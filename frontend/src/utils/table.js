import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// The QR code on each table opens the website at /?table=5&code=…
const KEY = 'scannedTable';
const KEEP_FOR = 3 * 60 * 60 * 1000; // One visit. After that the customer scans again

const save = (scan) => AsyncStorage.setItem(KEY, JSON.stringify(scan)).catch(() => {});

// Runs once, before the first page is shown: remembers the table and opens its page
export const openFromTableCode = () => {
  if (Platform.OS !== 'web') return;
  const query = new URLSearchParams(window.location.search);
  const table = query.get('table') || '';
  const code = query.get('code') || '';
  if (!/^[1-9]\d{0,3}$/.test(table) || !code) return;
  save({ table, code, at: Date.now(), isNew: true });
  // The code leaves the address, so refreshing the page does not call again
  window.history.replaceState(null, '', '/table');
};

// { table, code, callId, isNew }, or null when no code was scanned on this visit
export const getScan = async () => {
  try {
    const scan = JSON.parse(await AsyncStorage.getItem(KEY));
    return scan && Date.now() - scan.at < KEEP_FOR ? scan : null;
  } catch {
    return null;
  }
};

export const updateScan = async (changes) => {
  const scan = await getScan();
  if (scan) await save({ ...scan, ...changes });
};

export const getScannedTable = async () => (await getScan())?.table || '';
