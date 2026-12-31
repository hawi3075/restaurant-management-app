import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Text } from '../i18n';

const TABS = [['Login', 'Sign In'], ['Signup', 'Sign Up']];

// Joins the sign in and sign up screens into one page with two tabs.
// `replace` keeps the back arrow going to the page the customer came from.
export default function AuthTabs({ active, navigation }) {
  return (
    <View className="flex-row bg-[#FEF7F3] border border-[#E8CDBB] p-1 rounded-2xl mb-5">
      {TABS.map(([screen, label]) => (
        <TouchableOpacity
          key={screen}
          accessibilityRole="tab"
          accessibilityState={{ selected: active === screen }}
          disabled={active === screen}
          onPress={() => navigation.replace(screen)}
          className={`flex-1 py-2.5 rounded-xl items-center ${active === screen ? 'bg-[#B8520B]' : ''}`}
        >
          <Text className={`text-xs font-black ${active === screen ? 'text-white' : 'text-[#B8520B]'}`}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}
