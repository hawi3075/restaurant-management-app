import React, { createContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BACKEND_URL } from '../api/backend';
import { turnOffAlerts } from '../utils/push';

export const AuthContext = createContext();

// True only when the server says the session is no longer valid. If the server
// can't be reached the saved session is kept.
const isTokenRejected = async (token) => {
  try {
    const response = await fetch(`${BACKEND_URL}/api/auth/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return response.status === 401;
  } catch {
    return false;
  }
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  // Load saved login data when the app starts
  useEffect(() => {
    const loadStorageData = async () => {
      try {
        const storedToken = await AsyncStorage.getItem('token');
        const storedUser = await AsyncStorage.getItem('user');

        if (storedToken && storedUser) {
          const parsedUser = JSON.parse(storedUser);

          // Only restore user if role exists
          if (parsedUser && parsedUser.role && !(await isTokenRejected(storedToken))) {
            setToken(storedToken);
            setUser(parsedUser);
          } else {
            // Invalid user data, or an expired session
            await AsyncStorage.removeItem('token');
            await AsyncStorage.removeItem('user');
            setUser(null);
          }
        }
      } catch (error) {
        console.log('Failed to load storage data:', error);

        // Clear corrupted storage
        await AsyncStorage.removeItem('token');
        await AsyncStorage.removeItem('user');
        setUser(null);
      } finally {
        setLoading(false);
      }
    };

    loadStorageData();
  }, []);

  // Login
  const login = async (newToken, userData) => {
    try {
      if (!newToken || !userData) {
        console.log('Login failed: token or user data is missing');
        return false;
      }

      // Ensure saved user has a role (default to 'customer') so navigator can route correctly
      const userToSave = Object.assign({}, userData, { role: userData.role || 'customer' });

      // Save token
      await AsyncStorage.setItem('token', newToken);

      // Save user including role
      await AsyncStorage.setItem('user', JSON.stringify(userToSave));

      // Update React state
      // This automatically makes App.js show
      // the correct role-based dashboard
      setToken(newToken);
      setUser(userToSave);

      return true;
    } catch (error) {
      console.log('Login saving error:', error);
      return false;
    }
  };

  // Logout
  const logout = async () => {
    try {
      turnOffAlerts(token); // Not awaited: signing out must work without internet
      await AsyncStorage.removeItem('token');
      await AsyncStorage.removeItem('user');

      setToken(null);
      setUser(null);

      console.log('User logged out successfully');
    } catch (error) {
      console.log('Logout error:', error);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        login,
        logout,
        loading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
