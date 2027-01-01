import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../i18n';

// The page buttons at the bottom. PhoneFrame already keeps every page above the phone's own
// buttons, so no extra space is added here: the bar sits right on top of them.
// items: [{ label, icon, active, badge, onPress }]; empty ones are skipped
export default function BottomBar({ items }) {
  return (
    <View className="absolute bottom-0 left-0 right-0 bg-white border-t border-[#EAE3DE] flex-row" style={{ height: 56 }}>
      {items.filter(Boolean).map(({ label, icon, active, badge, onPress }) => (
        <TouchableOpacity
          key={label}
          onPress={onPress}
          disabled={!onPress}
          accessibilityRole="tab"
          accessibilityState={{ selected: Boolean(active) }}
          className="flex-1 items-center justify-center"
        >
          <View>
            <Ionicons name={active ? icon : `${icon}-outline`} size={24} color={active ? '#B8520B' : '#757575'} />
            {badge > 0 ? (
              <View className="absolute bg-red-500 rounded-full items-center justify-center px-1" style={{ top: -4, left: 14, minWidth: 16, height: 16 }}>
                <Text className="text-white text-[9px] font-black">{badge > 99 ? '99+' : badge}</Text>
              </View>
            ) : null}
          </View>
          <Text numberOfLines={1} className={`text-[11px] mt-0.5 w-full text-center ${active ? 'font-bold text-[#B8520B]' : 'font-semibold text-gray-500'}`}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}
