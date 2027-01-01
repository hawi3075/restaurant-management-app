import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, StatusBar, Alert, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BACKEND_URL } from '../../api/backend';
import { authHeaders } from '../../api/auth';
import { askFirst } from '../../utils/dialog';

export default function SuperAdminDashboardScreen() {
  const [admins, setAdmins] = useState([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('Admin123!');

  const loadAdmins = async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/staff`, { headers: await authHeaders() });
      const data = await response.json();
      if (data.success) {
        setAdmins((data.staff || []).filter(user => ['admin', 'superadmin'].includes(String(user.role).toLowerCase())));
      }
    } catch (error) {
      console.error('Failed to load admins:', error);
    }
  };

  useEffect(() => { loadAdmins(); }, []);

  const createAdmin = async () => {
    if (!name.trim() || !email.trim()) return Alert.alert('Missing details', 'Enter an admin name and email.');
    try {
      const response = await fetch(`${BACKEND_URL}/api/staff`, {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password, role: 'admin', phone: '' })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Failed to create admin');
      setName(''); setEmail('');
      await loadAdmins();
    } catch (error) {
      Alert.alert('Unable to create admin', error.message);
    }

  };

  const updateAdmin = async (admin, changes) => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/staff/${admin._id}`, {
        method: 'PUT',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(changes)
      });
      if (response.ok) await loadAdmins();
    } catch (error) {
      console.error('Failed to update admin:', error);
    }
  };

  const deleteAdmin = (admin) => {
    askFirst(`Do you want to remove ${admin.name}?`, async () => {
      await fetch(`${BACKEND_URL}/api/staff/${admin._id}`, { method: 'DELETE', headers: await authHeaders() });
      await loadAdmins();
    }, { danger: true });
  };

  return (
    <View className="flex-1 bg-[#F8F9FC]">
      <StatusBar barStyle="dark-content" />
      <View className="flex-row items-center px-5 pt-12 pb-4 bg-white border-b border-[#EAE3DE]">
        <Image source={require('../../../assets/logo.png')} resizeMode="contain" style={{ width: 138, height: 54, borderRadius: 8 }} />
        <View className="ml-3 flex-1">
          <Text className="text-xs font-bold text-[#B8520B] uppercase">Lehem Control</Text>
          <Text className="text-2xl font-black text-[#1F130D]">Super Admin</Text>
        </View>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets className="flex-1" contentContainerClassName="px-5 pt-5">
        <View className="bg-white border border-[#EAE3DE] rounded-2xl p-4 mb-5">
          <Text className="text-base font-black text-[#1F130D] mb-3">Create admin</Text>
          <TextInput value={name} onChangeText={setName} placeholder="Full name" className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-xl px-4 py-3 mb-3 text-sm" />
          <TextInput value={email} onChangeText={setEmail} placeholder="Email" autoCapitalize="none" className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-xl px-4 py-3 mb-3 text-sm" />
          <TouchableOpacity onPress={createAdmin} className="bg-[#B8520B] rounded-xl py-3 items-center">
            <Text className="text-white text-sm font-black">Create Admin</Text>
          </TouchableOpacity>
        </View>
        {admins.map(admin => (
          <View key={admin._id} className="bg-white border border-[#EAE3DE] rounded-2xl p-4 mb-3">
            <View className="flex-row justify-between items-center">
              <View className="flex-1 pr-3">
                <Text className="text-sm font-black text-[#1F130D]">{admin.name}</Text>
                <Text className="text-sm text-gray-500">{admin.email}</Text>
              </View>
              {admin.role !== 'superadmin' && (
                <TouchableOpacity onPress={() => deleteAdmin(admin)} className="w-10 h-10 rounded-xl bg-red-50 items-center justify-center">
                  <Ionicons name="trash-outline" size={20} color="#DC2626" />
                </TouchableOpacity>
              )}
            </View>
            {admin.role !== 'superadmin' && (
              <TouchableOpacity onPress={() => askFirst(`Do you want to ${admin.active ? 'deactivate' : 'activate'} ${admin.name}?`, () => updateAdmin(admin, { active: !admin.active }), { danger: admin.active })} className={`mt-3 py-2.5 rounded-xl items-center ${admin.active ? 'bg-orange-50' : 'bg-green-50'}`}>
                <Text className="text-sm font-black">{admin.active ? 'Deactivate' : 'Activate'}</Text>
              </TouchableOpacity>
            )}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
