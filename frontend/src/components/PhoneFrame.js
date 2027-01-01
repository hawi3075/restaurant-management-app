import React from 'react';
import { Modal as NativeModal, Platform, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardProvider, useKeyboardHeight } from '../utils/keyboard';

// Keeps pages and popups above the phone's navigation buttons and the keyboard.
// Popups open in their own window, so they need the same space again: import Modal from here.

export function PhoneProvider({ children }) {
  return (
    <SafeAreaProvider>
      <KeyboardProvider>{children}</KeyboardProvider>
    </SafeAreaProvider>
  );
}

export function PhoneFrame({ children }) {
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  // On iPhone the pages' own ScrollViews move for the keyboard
  const space = Platform.OS === 'ios' ? bottom : Math.max(bottom, keyboard);
  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF', paddingBottom: space }}>
      <View style={{ flex: 1, overflow: 'hidden' }}>{children}</View>
    </View>
  );
}

function PopupFrame({ children }) {
  const { bottom } = useSafeAreaInsets();
  const space = Math.max(bottom, useKeyboardHeight());
  return (
    <View style={{ flex: 1, paddingBottom: space }}>
      {children}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: space, backgroundColor: 'rgba(0,0,0,0.5)' }} />
    </View>
  );
}

export function Modal({ children, ...props }) {
  return (
    <NativeModal statusBarTranslucent navigationBarTranslucent {...props}>
      <PopupFrame>{children}</PopupFrame>
    </NativeModal>
  );
}

// Top space for a page header, clear of the clock and camera
export const useHeaderSpace = (smallest) => Math.max(smallest, useSafeAreaInsets().top + 8);
