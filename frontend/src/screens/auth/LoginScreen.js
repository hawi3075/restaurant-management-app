import React, { useState, useEffect, useContext } from 'react';
import { View, TouchableOpacity, ScrollView, StatusBar, ActivityIndicator, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { Text, TextInput } from '../../i18n';
import LanguageButton from '../../components/LanguageButton';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthContext } from '../../context/AuthContext';
import { useNavigation } from '@react-navigation/native';
import { BACKEND_URL } from '../../api/backend';
import AuthTabs from '../../components/AuthTabs';

WebBrowser.maybeCompleteAuthSession();

export default function LoginScreen() {
  const authContext = useContext(AuthContext);
  const navigation = useNavigation();
  // Safely fallback to a no-op function if context is not yet mounted to prevent type errors
  const login = authContext?.login || (() => {
    console.warn("AuthContext is missing or login function is not available.");
  });

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  
  // Forgot Password States
  const [isForgotPassword, setIsForgotPassword] = useState(false); 
  const [forgotStep, setForgotStep] = useState('email'); // 'email' or 'reset'
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Status & Feedback States
  const [successMessage, setSuccessMessage] = useState('');
  const [loginError, setLoginError] = useState('');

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
      setIsLoading(true);
      setLoginError('');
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

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Google authentication failed');

      if (data.token && data.user) {
        const routeToRole = {
          ManagerDashboard: 'manager',
          KitchenDashboard: 'kitchen',
          WaiterDashboard: 'waiter',
          DriverDashboard: 'driver',
          CashierDashboard: 'cashier',
          CustomerLanding: 'customer'
        };
        const inferredRole = (data.user && data.user.role) ? data.user.role : (routeToRole[data.navigateTo] || 'customer');
        const userWithRole = Object.assign({}, data.user, { role: inferredRole });
        await login(data.token, userWithRole);
      }
    } catch (error) {
      setLoginError(error.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogin = async () => {
    if (!email || !password) {
      setLoginError('Please enter both email and password.');
      return;
    }

    setIsLoading(true);
    setLoginError('');

    try {
      const cleanEmail = email.trim();
      const response = await fetch(`${BACKEND_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, username: cleanEmail, password }),
      });

      const data = await response.json();
      setIsLoading(false);

      if (!response.ok) {
        setLoginError(response.status === 403 ? data.message : 'invalid email or password');
        return;
      }

      if (data.token && data.user) {
        const routeToRole = {
          ManagerDashboard: 'manager',
          KitchenDashboard: 'kitchen',
          WaiterDashboard: 'waiter',
          DriverDashboard: 'driver',
          CashierDashboard: 'cashier',
          CustomerLanding: 'customer'
        };
        const inferredRole = (data.user && data.user.role) ? data.user.role : (routeToRole[data.navigateTo] || 'customer');
        const userWithRole = Object.assign({}, data.user, { role: inferredRole });
        await login(data.token, userWithRole);
      }

    } catch (error) {
      setIsLoading(false);
      console.error('Login Error:', error);
      setLoginError('invalid email or password');
    }
  };

  const handleSendResetLink = async () => {
    if (!email) {
      Alert.alert('Error', 'Please enter your email address.');
      return;
    }

    try {
      setIsLoading(true);
      setSuccessMessage('');
      setLoginError('');
      const response = await fetch(`${BACKEND_URL}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await response.json();
      setIsLoading(false);

      if (!response.ok) {
        throw new Error(data.message || 'Failed to send reset instructions.');
      }

      setSuccessMessage('Password reset instructions have been sent to your email.');
      setForgotStep('reset'); 
    } catch (error) {
      setIsLoading(false);
      Alert.alert('Error', error.message || 'Server connection failed.');
    }
  };

  const handleResetPassword = async () => {
    if (!resetToken || !newPassword) {
      Alert.alert('Error', 'Please enter both the reset token and your new password.');
      return;
    }

    try {
      setIsLoading(true);
      setSuccessMessage('');
      setLoginError('');
      const response = await fetch(`${BACKEND_URL}/api/auth/reset-password/${resetToken.trim()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword }),
      });

      const data = await response.json();
      setIsLoading(false);

      if (!response.ok) {
        throw new Error(data.message || 'Failed to reset password.');
      }

      setSuccessMessage('Your password has been updated.');
      
      setTimeout(() => {
        setIsForgotPassword(false);
        setForgotStep('email');
        setResetToken('');
        setNewPassword('');
        setSuccessMessage('');
      }, 2000);
      
    } catch (error) {
      setIsLoading(false);
      Alert.alert('Error', error.message || 'Server connection failed.');
    }
  };

  return (
    <View className="flex-1 bg-[#F8F9FC] items-center">
      <KeyboardAvoidingView
        className="flex-1 w-full items-center"
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
      <View className="w-full max-w-[440px] flex-1 bg-[#F8F9FC] relative shadow-2xl border-x border-[#EAE3DE]">
        <StatusBar barStyle="dark-content" backgroundColor="#F8F9FC" />

        {/* Back Button Header */}
        <View className="px-6 pt-6 pb-2 z-10 flex-row justify-between items-center">
          <TouchableOpacity 
            onPress={() => {
              setSuccessMessage('');
              setLoginError('');
              if (isForgotPassword) {
                if (forgotStep === 'reset') {
                  setForgotStep('email');
                } else {
                  setIsForgotPassword(false);
                }
              } else {
                // Was previously a no-op here — the back arrow did nothing
                // when not in the forgot-password flow. Now it actually
                // navigates back to whichever screen the user came from.
                navigation.goBack();
              }
            }} 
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
          {/* Header Title */}
          <View className="items-center mb-6">
            <View className="w-12 h-12 bg-[#FEF7F3] rounded-2xl border border-[#B8520B]/30 items-center justify-center mb-3 shadow-xs">
              <Ionicons name={isForgotPassword ? "key-outline" : "restaurant"} size={24} color="#B8520B" />
            </View>
            <Text className="text-3xl font-black text-[#1F130D] mb-1">
              {isForgotPassword ? (forgotStep === 'email' ? 'Reset Password' : 'New Password') : 'Welcome Back'}
            </Text>
            <Text className="text-xs text-gray-500 text-center px-4">
              {isForgotPassword 
                ? (forgotStep === 'email' 
                    ? 'Enter your email address and we will send you instructions.' 
                    : 'Enter the reset token from your email and your new password.')
                : 'Sign in to your Lhem account'}
            </Text>
          </View>

          {!isForgotPassword && <AuthTabs active="Login" navigation={navigation} />}

          {/* Success Feedback Banner */}
          {successMessage ? (
            <View className="bg-emerald-50 border border-emerald-300 p-4 rounded-2xl mb-4 flex-row items-center">
              <Ionicons name="checkmark-circle" size={18} color="#059669" style={{ marginRight: 8 }} />
              <Text className="text-emerald-700 text-xs font-bold flex-1">{successMessage}</Text>
            </View>
          ) : null}

          {/* Login Error / Invalid Text Banner */}
          {loginError ? (
            <View className="bg-emerald-50 border border-emerald-300 p-4 rounded-2xl mb-4 flex-row items-center">
              <Ionicons name="alert-circle" size={18} color="#059669" style={{ marginRight: 8 }} />
              <Text className="text-emerald-700 text-xs font-bold flex-1">{loginError}</Text>
            </View>
          ) : null}

          {/* Form Container */}
          <View className="bg-white p-6 rounded-3xl border border-[#EAE3DE] shadow-xs mb-6">
            
            {!isForgotPassword ? (
              <>
                {/* Email Field */}
                <View className="mb-4">
                  <Text className="text-xs font-bold text-[#1F130D] mb-1.5">Email Address</Text>
                  <TextInput 
                    placeholder="you@example.com"
                    placeholderTextColor="#9E9E9E"
                    value={email}
                    onChangeText={(val) => { setEmail(val); setLoginError(''); }}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-2xl px-4 py-3 text-xs text-[#1F130D]"
                    editable={!isLoading}
                  />
                </View>

                {/* Password Field with Eye Icon */}
                <View className="mb-4">
                  <Text className="text-xs font-bold text-[#1F130D] mb-1.5">Password</Text>
                  <View className="relative justify-center">
                    <TextInput 
                      placeholder="••••••••"
                      placeholderTextColor="#9E9E9E"
                      value={password}
                      onChangeText={(val) => { setPassword(val); setLoginError(''); }}
                      secureTextEntry={!showPassword}
                      className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-2xl pl-4 pr-12 py-3 text-xs text-[#1F130D]"
                      editable={!isLoading}
                    />
                    <TouchableOpacity 
                      onPress={() => setShowPassword(!showPassword)}
                      className="absolute right-4 p-1"
                    >
                      <Ionicons name={showPassword ? "eye-off" : "eye"} size={20} color="#9E9E9E" />
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Forgot Password Link */}
                <TouchableOpacity onPress={() => { setSuccessMessage(''); setLoginError(''); setIsForgotPassword(true); setForgotStep('email'); }} className="self-end mb-6">
                  <Text className="text-[11px] font-bold text-[#B8520B]">Forgot Password?</Text>
                </TouchableOpacity>

                {/* Sign In Button */}
                <TouchableOpacity 
                  onPress={handleLogin}
                  className={`bg-[#B8520B] py-3.5 rounded-2xl items-center shadow-md mb-4 ${isLoading ? 'opacity-60' : 'active:opacity-90'}`}
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color="white" />
                  ) : (
                    <Text className="text-white font-black text-xs">Sign In</Text>
                  )}
                </TouchableOpacity>

                {/* Divider */}
                <View className="flex-row items-center my-4">
                  <View className="flex-1 h-[1px] bg-[#EAE3DE]" />
                  <Text className="mx-3 text-[10px] text-gray-400 font-semibold">Or continue with</Text>
                  <View className="flex-1 h-[1px] bg-[#EAE3DE]" />
                </View>

                {/* Social Login (Google only) */}
                <TouchableOpacity 
                  disabled={!request || isLoading}
                  onPress={async () => {
                    try {
                      const res = await promptAsync();
                      if (!res || res.type !== 'success') {
                        setLoginError('invalid email or password');
                      }
                    } catch (err) {
                      console.error('Google prompt error', err);
                      setLoginError('invalid email or password');
                    }
                  }}
                  className="bg-[#F8F9FC] border border-[#EAE3DE] py-3.5 rounded-2xl items-center flex-row justify-center"
                >
                  <Ionicons name="logo-google" size={16} color="#EA4335" />
                  <Text className="text-xs font-bold text-[#1F130D] ml-2">Continue with Google</Text>
                </TouchableOpacity>

                {/* Sign Up Link for users without an account */}
                <TouchableOpacity onPress={() => navigation.replace('Signup')} className="items-center mt-3">
                  <Text className="text-xs text-gray-500">Don't have an account? <Text className="text-[#B8520B] font-bold">Sign Up</Text></Text>
                </TouchableOpacity>
              </>
            ) : forgotStep === 'email' ? (
              <>
                <View className="mb-4">
                  <Text className="text-xs font-bold text-[#1F130D] mb-1.5">Email Address</Text>
                  <TextInput 
                    placeholder="you@example.com"
                    placeholderTextColor="#9E9E9E"
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-2xl px-4 py-3 text-xs text-[#1F130D]"
                    editable={!isLoading}
                  />
                </View>

                <TouchableOpacity 
                  onPress={handleSendResetLink}
                  className={`bg-[#B8520B] py-3.5 rounded-2xl items-center shadow-md mb-4 mt-2 ${isLoading ? 'opacity-60' : 'active:opacity-90'}`}
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color="white" />
                  ) : (
                    <Text className="text-white font-black text-xs">Send Reset Instructions</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity 
                  onPress={() => { setSuccessMessage(''); setLoginError(''); setIsForgotPassword(false); }}
                  className="items-center py-2"
                >
                  <Text className="text-xs font-bold text-gray-500">Remember your password? <Text className="text-[#B8520B]">Sign In</Text></Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <View className="mb-4">
                  <Text className="text-xs font-bold text-[#1F130D] mb-1.5">Reset Token (from Email)</Text>
                  <TextInput 
                    placeholder="Paste 64-char token here"
                    placeholderTextColor="#9E9E9E"
                    value={resetToken}
                    onChangeText={setResetToken}
                    autoCapitalize="none"
                    className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-2xl px-4 py-3 text-xs text-[#1F130D]"
                    editable={!isLoading}
                  />
                </View>

                <View className="mb-4">
                  <Text className="text-xs font-bold text-[#1F130D] mb-1.5">New Password</Text>
                  <View className="relative justify-center">
                    <TextInput 
                      placeholder="••••••••"
                      placeholderTextColor="#9E9E9E"
                      value={newPassword}
                      onChangeText={setNewPassword}
                      secureTextEntry={!showNewPassword}
                      className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-2xl pl-4 pr-12 py-3 text-xs text-[#1F130D]"
                      editable={!isLoading}
                    />
                    <TouchableOpacity 
                      onPress={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-4 p-1"
                    >
                      <Ionicons name={showNewPassword ? "eye-off" : "eye"} size={20} color="#9E9E9E" />
                    </TouchableOpacity>
                  </View>
                </View>

                <TouchableOpacity 
                  onPress={handleResetPassword}
                  className={`bg-[#B8520B] py-3.5 rounded-2xl items-center shadow-md mb-4 mt-2 ${isLoading ? 'opacity-60' : 'active:opacity-90'}`}
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color="white" />
                  ) : (
                    <Text className="text-white font-black text-xs">Update Password</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity 
                  onPress={() => setForgotStep('email')}
                  className="items-center py-2"
                >
                  <Text className="text-xs font-bold text-gray-500">Didn't receive token? <Text className="text-[#B8520B]">Resend</Text></Text>
                </TouchableOpacity>
              </>
            )}

          </View>
        </ScrollView>
      </View>
      </KeyboardAvoidingView>
    </View>
  );
}