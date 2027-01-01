import { Platform, Vibration } from 'react-native';

// Two short beeps (website only) and a vibration, to call someone's attention
export const alertStaff = () => {
  try {
    Vibration.vibrate([0, 400, 200, 400]);
    if (Platform.OS !== 'web' || !window.AudioContext) return;
    const audio = new window.AudioContext();
    [0, 0.3].forEach((start) => {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = 880;
      volume.gain.value = 0.25;
      tone.connect(volume).connect(audio.destination);
      tone.start(audio.currentTime + start);
      tone.stop(audio.currentTime + start + 0.18);
    });
    setTimeout(() => audio.close(), 1000);
  } catch {
    // The message on the screen is still there
  }
};
