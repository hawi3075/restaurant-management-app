import { Alert, Platform } from 'react-native';

// react-native-web ships Alert.alert as an empty function, so on the website
// messages never appeared and their buttons never ran. Use browser dialogs.
if (Platform.OS === 'web') {
  Alert.alert = (title, message, buttons = []) => {
    const text = [title, message].filter(Boolean).join('\n\n');
    const cancel = buttons.find((button) => button.style === 'cancel');
    const action = buttons.find((button) => button !== cancel);

    if (cancel && action) {
      (window.confirm(text) ? action : cancel).onPress?.();
      return;
    }
    window.alert(text);
    (action || cancel)?.onPress?.();
  };
}
