import React, { useState, useEffect, useContext } from 'react';
import { View, TouchableOpacity, ScrollView, StatusBar, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { Text, TextInput } from '../../i18n';
import LanguageButton from '../../components/LanguageButton';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthContext } from '../../context/AuthContext';
import { BACKEND_URL } from '../../api/backend';
import AuthTabs from '../../components/AuthTabs';

WebBrowser.maybeCompleteAuthSession();

export default function SignupScreen({ navigation }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  
  const { login } = useContext(AuthContext);
  
  // State for center popup modal success/warning handling
  const [modalVisible, setModalVisible] = useState(false);
  const [modalMessage, setModalMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);

  // States for toggling password visibility
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId: '801403267793-ktbmci8hevllseach2e5jn101dgpf4mc.apps.googleusercontent.com',
    androidClientId: '801403267793-ktbmci8hevllseach2e5jn101dgpf4mc.apps.googleusercontent.com',
    useProxy: true,
  });

  useEffect(() => {
    if (response?.type === 'success') {
      const { authentication } = response;
      if (authentication?.accessToken) {
        handleGoogleBackendAuth(authentication.accessToken);
      }
    }
  }, [response]);

  const handleGoogleBackendAuth = async (token) => {
    try {
      setLoading(true);
      const userInfoResponse = await fetch('https://www.googleapis.com/userinfo/v2/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const googleUser = await userInfoResponse.json();

      const res = await fetch(`${BACKEND_URL}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessToken: token,
          name: googleUser.name,
        }),
      });

      let data;
      try {
        data = await res.json();
      } catch (e) {
        data = { message: 'Server error or invalid response format.' };
      }
      
      if (!res.ok) {
        setIsSuccess(false);
        setModalMessage(data.message || 'Google authentication failed');
        setModalVisible(true);
        return;
      }

      if (data.token && data.user) {
        const routeToRole = {
          ManagerDashboard: 'manager',
          KitchenDashboard: 'kitchen',
          WaiterDashboard: 'waiter',
          DriverDashboard: 'driver',
          CustomerLanding: 'customer'
        };
        const inferredRole = (data.user && data.user.role) ? data.user.role : (routeToRole[data.navigateTo] || 'customer');
        const userWithRole = Object.assign({}, data.user, { role: inferredRole });
        await login(data.token, userWithRole);
      }

      setModalVisible(false);
      setLoading(false);
      return;

    } catch (error) {
      setIsSuccess(false);
      setModalMessage('Network error or server is offline.');
      setModalVisible(true);
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async () => {
    if (!name.trim() || !email.trim() || !phone.trim() || !password || !confirmPassword) {
      setIsSuccess(false);
      setModalMessage('Please fill in all required fields.');
      setModalVisible(true);
      return;
    }

    if (password !== confirmPassword) {
      setIsSuccess(false);
      setModalMessage('Passwords do not match.');
      setModalVisible(true);
      return;
    }

    try {
      setLoading(true);

      const response = await fetch(`${BACKEND_URL}/api/auth/signup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          phone: phone.trim(),
          role: 'customer',
        }),
      });

      let data;
      try {
        data = await response.json();
      } catch (e) {
        data = {};
      }

      if (!response.ok) {
        setIsSuccess(false);
        setModalMessage(data.message || 'Registration failed.');
        setModalVisible(true);
        setLoading(false);
        return;
      }

      if (data.token && data.user) {
        const routeToRole = {
          ManagerDashboard: 'manager',
          KitchenDashboard: 'kitchen',
          WaiterDashboard: 'waiter',
          DriverDashboard: 'driver',
          CustomerLanding: 'customer'
        };
        const inferredRole = (data.user && data.user.role) ? data.user.role : (routeToRole[data.navigateTo] || 'customer');
        const userWithRole = Object.assign({}, data.user, { role: inferredRole });
        await login(data.token, userWithRole);
      }

    } catch (error) {
      setIsSuccess(false);
      setModalMessage('Network error or server is offline.');
      setModalVisible(true);
    } finally {
      setLoading(false);
    }
  };

  const handleModalClose = () => {
    setModalVisible(false);
  };

  return (
    <View className="flex-1 bg-[#F8F9FC] items-center">
      <KeyboardAvoidingView
        className="flex-1 w-full items-center"
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
      <View className="w-full max-w-[440px] flex-1 bg-[#F8F9FC] relative shadow-2xl border-x border-[#EAE3DE]">
        <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

        {/* Back Button Header */}
        <View className="px-6 pt-6 pb-2 z-10 flex-row justify-between items-center">
          <TouchableOpacity 
            onPress={() => navigation.goBack()} 
            className="w-10 h-10 bg-white rounded-2xl items-center justify-center border border-[#EAE3DE] active:scale-95 shadow-xs"
          >
            <Ionicons name="arrow-back" size={20} color="#1F130D" />
          </TouchableOpacity>
          <LanguageButton />
        </View>

        <ScrollView
          showsVerticalScrollIndicator
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: 32 }}
          className="flex-1 pt-4 px-6"
        >
          <View className="items-center mb-6">
            <View className="w-12 h-12 bg-[#FEF7F3] rounded-2xl border border-[#B8520B]/30 items-center justify-center mb-3 shadow-xs">
              <Ionicons name="restaurant" size={24} color="#B8520B" />
            </View>
            <Text className="text-3xl font-black text-[#1F130D] mb-1">Create Account</Text>
            <Text className="text-xs text-gray-500 text-center px-4">Sign up to order your favourite meals</Text>
          </View>

          <AuthTabs active="Signup" navigation={navigation} />

          <View className="bg-white p-6 rounded-3xl border border-[#EAE3DE] shadow-xs mb-6">
          <View className="mb-2">
            <View className="mb-4">
              <Text className="text-xs font-bold text-[#1F130D] mb-1.5">Full Name</Text>
              <TextInput
                className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-2xl px-4 py-3 text-xs text-[#1F130D]"
                placeholder="Full Name"
                placeholderTextColor="#9E9E9E"
                value={name}
                onChangeText={setName}
              />
            </View>

            <View className="mb-4">
              <Text className="text-xs font-bold text-[#1F130D] mb-1.5">Email Address</Text>
              <TextInput
                className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-2xl px-4 py-3 text-xs text-[#1F130D]"
                placeholder="name@company.com"
                placeholderTextColor="#9E9E9E"
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                onChangeText={setEmail}
              />
            </View>

            <View className="mb-4">
              <Text className="text-xs font-bold text-[#1F130D] mb-1.5">Phone Number</Text>
              <TextInput
                className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-2xl px-4 py-3 text-xs text-[#1F130D]"
                placeholder="Phone Number"
                placeholderTextColor="#9E9E9E"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
              />
            </View>

            <View className="mb-4">
              <Text className="text-xs font-bold text-[#1F130D] mb-1.5">Password</Text>
              <View className="relative justify-center">
                <TextInput
                  className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-2xl pl-4 pr-12 py-3 text-xs text-[#1F130D]"
                  placeholder="••••••••"
                  placeholderTextColor="#9E9E9E"
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                />
                <TouchableOpacity 
                  onPress={() => setShowPassword(!showPassword)}
                  className="absolute right-4 p-1"
                >
                  <Ionicons name={showPassword ? "eye-off" : "eye"} size={20} color="#9E9E9E" />
                </TouchableOpacity>
              </View>
            </View>

            <View className="mb-4">
              <Text className="text-xs font-bold text-[#1F130D] mb-1.5">Confirm Password</Text>
              <View className="relative justify-center">
                <TextInput
                  className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-2xl pl-4 pr-12 py-3 text-xs text-[#1F130D]"
                  placeholder="••••••••"
                  placeholderTextColor="#9E9E9E"
                  secureTextEntry={!showConfirmPassword}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                />
                <TouchableOpacity 
                  onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-4 p-1"
                >
                  <Ionicons name={showConfirmPassword ? "eye-off" : "eye"} size={20} color="#9E9E9E" />
                </TouchableOpacity>
              </View>
            </View>
          </View>

          <TouchableOpacity
            onPress={handleSignup}
            disabled={loading}
            className={`bg-[#B8520B] py-3.5 rounded-2xl items-center shadow-md mb-4 ${loading ? 'opacity-60' : 'active:opacity-90'}`}
          >
            <Text className="text-xs font-black text-white">
              {loading ? 'Creating Account...' : 'Sign Up'}
            </Text>
          </TouchableOpacity>

          <View className="flex-row items-center my-4">
            <View className="flex-1 h-[1px] bg-[#EAE3DE]" />
            <Text className="mx-3 text-[10px] text-gray-400 font-semibold">Or continue with</Text>
            <View className="flex-1 h-[1px] bg-[#EAE3DE]" />
          </View>

          <View className="mb-3">
            <TouchableOpacity
              disabled={!request || loading}
              onPress={() => promptAsync()}
              className="w-full bg-white py-2 rounded-xl border-2 border-slate-200 flex-row items-center justify-center space-x-2 shadow-sm active:scale-95"
            >
              <Ionicons name="logo-google" size={15} color="#EA4335" />
              <Text className="text-[11px] font-black text-slate-700">Continue with Google</Text>
            </TouchableOpacity>
          </View>

          </View>
        </ScrollView>
      </View>
      </KeyboardAvoidingView>

      {/* Center Popup Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={modalVisible}
        onRequestClose={handleModalClose}
      >
        <View className="flex-1 bg-black/50 items-center justify-center px-4">
          <View className="bg-white w-full max-w-[280px] p-5 rounded-3xl items-center shadow-2xl border border-slate-100">
            <View className={`w-12 h-12 rounded-2xl items-center justify-center mb-3 ${isSuccess ? 'bg-green-50' : 'bg-red-50'}`}>
              <Ionicons 
                name={isSuccess ? "checkmark-circle" : "alert-circle"} 
                size={24} 
                color={isSuccess ? "#22C55E" : "#EF4444"} 
              />
            </View>
            <Text className="text-base font-black text-slate-900 mb-1 text-center">
              {isSuccess ? 'Success' : 'Notice'}
            </Text>
            <Text className="text-xs font-bold text-slate-500 text-center mb-5">{modalMessage}</Text>
            <TouchableOpacity
              onPress={handleModalClose}
              className="w-full bg-[#B8520B] py-3 rounded-xl items-center shadow-md active:scale-95"
            >
              <Text className="text-xs font-black text-white uppercase tracking-wider">OK</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}