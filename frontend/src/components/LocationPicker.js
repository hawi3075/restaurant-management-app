import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, TouchableOpacity, View } from 'react-native';
import { Modal } from './PhoneFrame';
import { Ionicons } from '@expo/vector-icons';
import CustomMap from './CustomMap';
import { Text, TextInput } from '../i18n';
import { CITY, PLACES, isLink, nameOfPosition, readMapLink, searchPlaces } from '../utils/maps';

const canLocate = Platform.OS === 'web' && typeof navigator !== 'undefined' && Boolean(navigator.geolocation);

// `value` is { name, latitude, longitude }, or null before a place is chosen
export default function LocationPicker({ visible, value, onClose, onConfirm }) {
  const [place, setPlace] = useState(null);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const latest = useRef(0); // Ignores answers that arrive after a newer choice

  useEffect(() => {
    if (!visible) return;
    setPlace(value);
    setSearch('');
    setResults([]);
    setNote('');
    setBusy(false);
  }, [visible]);

  const choose = async ({ latitude, longitude, name }) => {
    const turn = ++latest.current;
    setResults([]);
    setNote('');
    setBusy(false);
    setPlace({ latitude, longitude, name: name || '' });
    if (name) return;
    try {
      const found = await nameOfPosition({ latitude, longitude });
      if (turn === latest.current && found) setPlace((now) => (now && !now.name ? { ...now, name: found } : now));
    } catch {
      // The customer can type the name
    }
  };

  const runSearch = async () => {
    const text = search.trim();
    if (!text) return;
    const position = readMapLink(text);
    if (position) {
      choose(position);
      return;
    }
    setResults([]);
    if (isLink(text)) {
      setNote('This link does not show the exact place. Please tap your place on the map.');
      return;
    }
    const turn = ++latest.current;
    setBusy(true);
    setNote('');
    try {
      const found = await searchPlaces(text);
      if (turn !== latest.current) return;
      setResults(found);
      if (!found.length) setNote('Place not found. Please tap your place on the map.');
    } catch {
      if (turn === latest.current) setNote('Search is not working now. Please tap your place on the map.');
    } finally {
      if (turn === latest.current) setBusy(false);
    }
  };

  const findMe = () => {
    const turn = ++latest.current;
    setBusy(true);
    setNote('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { if (turn === latest.current) choose({ latitude: coords.latitude, longitude: coords.longitude }); },
      () => {
        if (turn !== latest.current) return;
        setBusy(false);
        setNote('We could not find your location. Please tap your place on the map.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const ready = Boolean(place?.name.trim());

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View className="flex-1 justify-end items-center bg-black/50">
        <View className="bg-white w-full max-w-[440px] rounded-t-3xl max-h-[92%]">
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20 }}>
            <View className="flex-row justify-between items-center mb-3">
              <Text className="text-base font-black text-[#1F130D]">Select Delivery Location</Text>
              <TouchableOpacity onPress={onClose} accessibilityLabel="Close map">
                <Ionicons name="close" size={20} color="#757575" />
              </TouchableOpacity>
            </View>

            <View className="flex-row gap-2 mb-2">
              <TextInput
                className="flex-1 min-w-0 bg-[#F8F9FC] border border-[#EAE3DE] p-3 rounded-xl text-xs text-[#1F130D]"
                placeholder="Search a place or paste a map link"
                placeholderTextColor="#9CA3AF"
                value={search}
                onChangeText={setSearch}
                onSubmitEditing={runSearch}
                returnKeyType="search"
                autoCapitalize="none"
              />
              <TouchableOpacity onPress={runSearch} accessibilityLabel="Search place" className="w-11 bg-[#B8520B] rounded-xl items-center justify-center">
                {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="search" size={16} color="#FFFFFF" />}
              </TouchableOpacity>
            </View>

            {results.map((result) => (
              <TouchableOpacity key={result.id} onPress={() => choose(result)} className="flex-row items-center p-2.5 mb-1.5 rounded-xl bg-[#FEF7F3] border border-[#E8CDBB]">
                <Ionicons name="location-outline" size={16} color="#B8520B" />
                <View className="flex-1 ml-2">
                  <Text className="text-xs font-bold text-[#1F130D]" numberOfLines={1}>{result.name}</Text>
                  <Text className="text-[10px] text-gray-500" numberOfLines={1}>{result.detail}</Text>
                </View>
              </TouchableOpacity>
            ))}
            {note ? <Text className="text-xs font-bold text-red-600 mb-2">{note}</Text> : null}

            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" className="mb-3">
              {canLocate && (
                <TouchableOpacity onPress={findMe} className="flex-row items-center px-3 py-2 rounded-xl mr-2 bg-[#B8520B]">
                  <Ionicons name="locate" size={13} color="#FFFFFF" />
                  <Text className="text-[11px] font-bold text-white ml-1">Use my location</Text>
                </TouchableOpacity>
              )}
              {PLACES.map((item) => (
                <TouchableOpacity key={item.name} onPress={() => choose(item)} className="px-3 py-2 rounded-xl mr-2 bg-[#FEF7F3] border border-[#E8CDBB]">
                  <Text className="text-[11px] font-bold text-[#B8520B]">{item.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <View className="h-64 rounded-2xl overflow-hidden mb-2 border border-[#EAE3DE]">
              <CustomMap position={{ latitude: (place || CITY).latitude, longitude: (place || CITY).longitude }} onPick={choose} />
            </View>
            <Text className="text-[11px] text-gray-500 mb-3 text-center">Tap the map or drag the pin to your exact place</Text>

            <Text className="text-[11px] text-gray-500 mb-1 font-bold">Selected Location Name</Text>
            <TextInput
              className="bg-[#F8F9FC] border border-[#EAE3DE] p-3 rounded-xl text-xs text-[#1F130D] mb-4 font-bold"
              value={place?.name || ''}
              onChangeText={(name) => setPlace((now) => now && { ...now, name })}
              editable={Boolean(place)}
              placeholder={place ? 'Location name or landmark' : 'Choose a place first'}
              placeholderTextColor="#9CA3AF"
            />

            <TouchableOpacity
              onPress={() => { latest.current++; onConfirm({ ...place, name: place.name.trim() }); }}
              disabled={!ready}
              className={`bg-[#B8520B] py-3.5 rounded-xl items-center ${ready ? 'active:opacity-95' : 'opacity-50'}`}
            >
              <Text className="text-white font-bold text-xs uppercase tracking-wider">Confirm Location</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
