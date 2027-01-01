import React, { useEffect, useState } from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Modal } from './PhoneFrame';
import { Text } from '../i18n';
import { Ionicons } from '@expo/vector-icons';
import { closeDialog, listenForDialogs } from '../utils/dialog';

const LOOKS = {
  question: { icon: 'help', color: '#B8520B', circle: 'bg-[#FEF7F3] border-[#E8CDBB]' },
  danger: { icon: 'alert', color: '#DC2626', circle: 'bg-red-50 border-red-100' },
  success: { icon: 'checkmark', color: '#16A34A', circle: 'bg-green-50 border-green-100' },
  info: { icon: 'information', color: '#B8520B', circle: 'bg-[#FEF7F3] border-[#E8CDBB]' },
};

const lookOf = ({ title, buttons }) => {
  if (buttons.some((button) => button.style === 'destructive')) return 'danger';
  if (buttons.some((button) => button.style === 'cancel')) return 'question';
  if (/error|fail|unable|invalid|missing/i.test(title)) return 'danger';
  if (/success|approved|accepted|verified|sent|thank/i.test(title)) return 'success';
  return 'info';
};

export default function AppDialog() {
  const [dialog, setDialog] = useState(null);
  useEffect(() => listenForDialogs(setDialog), []);

  const look = dialog ? lookOf(dialog) : 'info';

  // Good news closes by itself, so staff do not have to tap twice
  useEffect(() => {
    if (!dialog?.autoClose || look !== 'success') return undefined;
    const timer = setTimeout(() => closeDialog(dialog.id), 2500);
    return () => clearTimeout(timer);
  }, [dialog, look]);

  if (!dialog) return null;

  const { icon, color, circle } = LOOKS[look];
  const cancel = dialog.buttons.find((button) => button.style === 'cancel');
  const stacked = dialog.buttons.length > 2;

  return (
    <Modal
      key={dialog.id}
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        // Back or Escape means "No"
        if (cancel || dialog.buttons.length === 1) closeDialog(dialog.id, cancel || dialog.buttons[0]);
      }}
    >
      <View className="flex-1 bg-black/60 justify-center items-center px-5">
        <View className="w-full max-w-[340px] bg-white rounded-3xl p-6 shadow-2xl items-center border border-[#EAE3DE]">
          <View className={`w-16 h-16 rounded-full items-center justify-center mb-4 border ${circle}`}>
            <Ionicons name={icon} size={32} color={color} />
          </View>
          <Text className="text-lg font-black text-[#1F130D] text-center mb-1.5">{dialog.title}</Text>
          {dialog.message ? (
            <Text className="text-sm text-gray-600 text-center leading-relaxed">{dialog.message}</Text>
          ) : null}

          <View className={`${stacked ? '' : 'flex-row'} gap-3 w-full mt-6`}>
            {dialog.buttons.map((button, index) => {
              const plain = button.style === 'cancel';
              const fill = button.style === 'destructive' ? 'bg-red-600 border-red-600' : 'bg-[#B8520B] border-[#B8520B]';
              return (
                <TouchableOpacity
                  key={index}
                  accessibilityRole="button"
                  onPress={() => closeDialog(dialog.id, button)}
                  className={`${stacked ? '' : 'flex-1'} py-3.5 px-3 rounded-2xl items-center border ${plain ? 'bg-[#FEF7F3] border-[#E8CDBB]' : fill}`}
                >
                  <Text className={`text-sm font-black text-center ${plain ? 'text-[#B8520B]' : 'text-white'}`}>{button.text || 'OK'}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}
