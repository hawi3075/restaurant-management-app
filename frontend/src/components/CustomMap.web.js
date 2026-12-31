import React, { useEffect, useRef, useState } from 'react';
import { TouchableOpacity, View } from 'react-native';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Text } from '../i18n';

// On a slow connection a map picture can hang. Each one is asked for again
// after a few seconds, the second time from a backup server.
const SERVERS = [
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  'https://a.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
];
const WAIT = 6000;

const MapPictures = L.GridLayer.extend({
  createTile(coords, done) {
    const image = document.createElement('img');
    image.alt = '';
    let attempt = -1;
    let timer;
    const tryNext = () => {
      clearTimeout(timer);
      attempt += 1;
      if (attempt === SERVERS.length) {
        image.onload = image.onerror = null;
        image.removeAttribute('src');
        done(new Error('Map picture did not load'), image);
        return;
      }
      timer = setTimeout(tryNext, WAIT);
      image.src = L.Util.template(SERVERS[attempt], coords);
    };
    image.onload = () => { clearTimeout(timer); image.onload = image.onerror = null; done(null, image); };
    image.onerror = tryNext;
    image.stop = () => { clearTimeout(timer); image.onload = image.onerror = null; image.removeAttribute('src'); };
    tryNext();
    return image;
  },
});

const PIN = L.divIcon({
  className: '',
  iconSize: [32, 42],
  iconAnchor: [16, 42],
  html: '<svg width="32" height="42" viewBox="0 0 32 42"><path d="M16 1C7.7 1 1 7.7 1 16c0 11 15 25 15 25s15-14 15-25C31 7.7 24.3 1 16 1z" fill="#B8520B" stroke="#fff" stroke-width="2"/><circle cx="16" cy="16" r="5.5" fill="#fff"/></svg>',
});

// Tap the map or drag the pin to choose a place
export default function CustomMap({ position, onPick }) {
  const box = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const pictures = useRef(null);
  const [state, setState] = useState('loading'); // loading, ready or failed
  const pick = useRef(onPick);
  pick.current = onPick;
  const { latitude, longitude } = position;

  useEffect(() => {
    const choose = ({ lat, lng }) => pick.current({ latitude: lat, longitude: lng });
    map.current = L.map(box.current).setView([latitude, longitude], 15);
    let shown = 0;
    pictures.current = new MapPictures({
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>, HOT, OSM France',
    });
    pictures.current.on('tileload', () => { shown += 1; setState('ready'); });
    pictures.current.on('tileunload', ({ tile }) => tile.stop());
    pictures.current.on('load', () => { if (!shown) setState('failed'); });
    pictures.current.addTo(map.current);
    marker.current = L.marker([latitude, longitude], { icon: PIN, draggable: true }).addTo(map.current);
    marker.current.on('dragend', () => choose(marker.current.getLatLng()));
    map.current.on('click', (event) => choose(event.latlng.wrap()));

    // The window slides open, so the map measures itself again when its size changes
    const watcher = new ResizeObserver(() => map.current?.invalidateSize());
    watcher.observe(box.current);
    return () => { watcher.disconnect(); map.current.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    marker.current?.setLatLng([latitude, longitude]);
    map.current?.panTo([latitude, longitude]);
  }, [latitude, longitude]);

  const tryAgain = () => {
    setState('loading');
    pictures.current.redraw();
  };

  return (
    <View style={{ width: '100%', height: '100%' }}>
      <div ref={box} style={{ width: '100%', height: '100%', zIndex: 0, background: '#FEF7F3' }} />
      {state === 'loading' && (
        <View style={{ pointerEvents: 'none' }} className="absolute bottom-7 left-0 right-0 items-center">
          <Text className="text-xs font-bold text-[#B8520B] bg-white px-3 py-1.5 rounded-full border border-[#E8CDBB]">Loading map...</Text>
        </View>
      )}
      {state === 'failed' && (
        <View className="absolute inset-0 bg-[#FEF7F3] items-center justify-center p-5">
          <Text className="text-sm font-black text-[#1F130D] text-center">The map could not load</Text>
          <Text className="text-xs text-gray-600 text-center mt-1 mb-3">Your internet may be slow. You can also search or choose a place above.</Text>
          <TouchableOpacity accessibilityRole="button" onPress={tryAgain} className="bg-[#B8520B] px-5 py-2.5 rounded-xl">
            <Text className="text-xs font-bold text-white">Try Again</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}
