import React from 'react';
import MapView, { Marker } from 'react-native-maps';

const VIEW = { latitudeDelta: 0.012, longitudeDelta: 0.012 };

// Tap the map or drag the pin to choose a place
export default function CustomMap({ position, onPick }) {
  const pick = (event) => onPick(event.nativeEvent.coordinate);
  return (
    <MapView style={{ width: '100%', height: '100%' }} region={{ ...position, ...VIEW }} onPress={pick}>
      <Marker coordinate={position} pinColor="#B8520B" draggable onDragEnd={pick} />
    </MapView>
  );
}
