import { Alert, Platform } from 'react-native';
import { translate } from '../i18n';

// Every message in the app goes through Alert.alert. Here it is sent to the
// AppDialog component so it uses the site's design instead of the browser's.
// iPhones keep the system dialog: iOS cannot open ours above an open form.
let queue = [];
let listener = null;
let nextId = 1;

const publish = () => listener?.(queue[0] || null);

export const listenForDialogs = (callback) => {
  listener = callback;
  publish();
  return () => { listener = null; };
};

export const closeDialog = (id, button) => {
  if (queue[0]?.id !== id) return; // Already answered, for example a double tap
  queue = queue.slice(1);
  publish();
  button?.onPress?.();
};

if (Platform.OS !== 'ios') {
  Alert.alert = (title, message = '', buttons) => {
    queue = [...queue, {
      id: nextId++,
      title,
      message,
      buttons: buttons?.length ? buttons : [{ text: 'OK' }],
      autoClose: !buttons?.length,
    }];
    if (queue.length === 1) publish();
  };
} else {
  const showSystemDialog = Alert.alert;
  Alert.alert = (title, message, buttons, options) => showSystemDialog(
    translate(title),
    translate(message),
    buttons?.map((button) => ({ ...button, text: translate(button.text) })),
    options,
  );
}

// Asks before an important action. `onYes` only runs when the answer is Yes.
export const askFirst = (message, onYes, { danger = false } = {}) =>
  Alert.alert('Are you sure?', message, [
    { text: 'No', style: 'cancel' },
    { text: 'Yes', style: danger ? 'destructive' : 'default', onPress: onYes },
  ]);
