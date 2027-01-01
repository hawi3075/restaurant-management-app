import { useEffect, useState } from 'react';
import { KeyboardEvents, KeyboardProvider as Provider } from 'react-native-keyboard-controller';

// The app draws behind the phone's own bars, so heights are measured from the very bottom of the screen
export const KeyboardProvider = ({ children }) => (
  <Provider statusBarTranslucent navigationBarTranslucent>{children}</Provider>
);

export function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const shown = KeyboardEvents.addListener('keyboardDidShow', (event) => setHeight(event.height));
    const hidden = KeyboardEvents.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return height;
}
