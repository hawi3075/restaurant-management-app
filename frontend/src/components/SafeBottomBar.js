import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function SafeBottomBar({ children, className }) {
  const insets = useSafeAreaInsets();

  return (
    <View className={className} style={{ paddingBottom: Math.max(insets.bottom, 10) }}>
      {children}
    </View>
  );
}
