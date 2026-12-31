import AsyncStorage from '@react-native-async-storage/async-storage';

// Headers for requests that need a signed-in user
export const authHeaders = async (extra = {}) => {
  const token = await AsyncStorage.getItem('token');
  return { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra };
};
