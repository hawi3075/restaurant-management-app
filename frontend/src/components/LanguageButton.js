import React, { useState } from 'react';
import { Text as PlainText, TouchableOpacity, View } from 'react-native';
import { Modal } from './PhoneFrame';
import { Ionicons } from '@expo/vector-icons';
import { LANGUAGES, Text, setLanguage, useLanguage } from '../i18n';

// `dark` is for the dark header on the home page. Pass `children` to open the
// language list from something else, such as a row in the profile page.
export default function LanguageButton({ dark = false, className = '', children }) {
  const language = useLanguage();
  const [open, setOpen] = useState(false);
  const active = LANGUAGES.find((item) => item.code === language);

  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Change language"
        className={children ? className : `h-9 px-2.5 rounded-xl flex-row items-center border ${dark ? 'bg-[#B8520B]/20 border-[#B8520B]/60' : 'bg-[#FEF7F3] border-[#E8CDBB]'} ${className}`}
      >
        {children || (
          <>
            <Ionicons name="globe-outline" size={16} color={dark ? '#FFFFFF' : '#B8520B'} />
            <PlainText className={`text-xs font-black ml-1 ${dark ? 'text-white' : 'text-[#B8520B]'}`}>{active.short}</PlainText>
          </>
        )}
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View className="flex-1 bg-black/60 justify-center items-center px-5">
          <View className="w-full max-w-[340px] bg-white rounded-3xl p-6 shadow-2xl border border-[#EAE3DE]">
            <View className="items-center mb-5">
              <View className="w-16 h-16 rounded-full items-center justify-center mb-3 border bg-[#FEF7F3] border-[#E8CDBB]">
                <Ionicons name="globe-outline" size={30} color="#B8520B" />
              </View>
              <Text className="text-lg font-black text-[#1F130D] text-center">Choose your language</Text>
            </View>

            {LANGUAGES.map((item) => {
              const chosen = item.code === language;
              return (
                <TouchableOpacity
                  key={item.code}
                  accessibilityRole="button"
                  onPress={() => { setLanguage(item.code); setOpen(false); }}
                  className={`flex-row items-center justify-between px-4 py-3.5 rounded-2xl border mb-2.5 ${chosen ? 'bg-[#B8520B] border-[#B8520B]' : 'bg-[#FEF7F3] border-[#E8CDBB]'}`}
                >
                  <PlainText className={`text-sm font-black ${chosen ? 'text-white' : 'text-[#1F130D]'}`}>{item.name}</PlainText>
                  {chosen && <Ionicons name="checkmark-circle" size={20} color="#FFFFFF" />}
                </TouchableOpacity>
              );
            })}

            <TouchableOpacity accessibilityRole="button" onPress={() => setOpen(false)} className="py-2.5 items-center">
              <Text className="text-xs font-bold text-gray-500">Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}
