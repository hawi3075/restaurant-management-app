import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '../i18n';
import { Ionicons } from '@expo/vector-icons';

const WORDS = ['Tap a star to rate', 'Very bad', 'Bad', 'Okay', 'Good', 'Excellent'];

// Stars start empty (0), so the first tap always shows
export default function StarRating({ value, onChange, size = 26, color = '#B8520B', centered = false }) {
  return (
    <View className={`mb-4 ${centered ? 'items-center' : ''}`}>
      <View className="flex-row">
        {[1, 2, 3, 4, 5].map((star) => (
          <TouchableOpacity
            key={star}
            onPress={() => onChange(star)}
            accessibilityRole="button"
            accessibilityLabel={`${star} ${star === 1 ? 'star' : 'stars'}`}
            className="p-1.5"
          >
            <Ionicons name={star <= value ? 'star' : 'star-outline'} size={size} color={color} />
          </TouchableOpacity>
        ))}
      </View>
      <Text className={`text-xs font-bold mt-1 ${value ? 'text-[#B8520B]' : 'text-gray-500'}`}>
        {value ? `${WORDS[value]} (${value} of 5)` : WORDS[0]}
      </Text>
    </View>
  );
}
