import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StatusBar, RefreshControl } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { BACKEND_URL } from '../../api/backend';

export default function CashierDashboardScreen({ navigation }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchPending = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/cashier/pending`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      setOrders(response.ok ? (data.orders || []) : []);
    } catch (error) {
      console.error('Cashier pending payments error:', error);
      setOrders([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { fetchPending(); }, [fetchPending]);

  const approvePayment = async (order, approved) => {
    try {
      const storedUser = await AsyncStorage.getItem('user');
      const user = storedUser ? JSON.parse(storedUser) : null;
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/${order._id}/payment-approval`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          approved,
          collectorId: user?.id,
          approverId: user?.id,
          paymentReference: order.paymentReference || `${order.paymentMethod || 'manual'}-${order._id}`
        })
      });
      if (response.ok) setOrders(current => current.filter(item => item._id !== order._id));
    } catch (error) {
      console.error('Payment approval error:', error);
    }
  };

  return (
    <View className="flex-1 bg-[#F8F9FC]">
      <StatusBar barStyle="dark-content" />
      <View className="px-5 pt-12 pb-4 bg-white border-b border-[#EAE3DE]">
        <Text className="text-xs font-bold text-[#B8520B] uppercase">Mead Operations</Text>
        <Text className="text-2xl font-black text-[#1F130D]">Cashier</Text>
      </View>
      <ScrollView
        className="flex-1 px-5 pt-5"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchPending(); }} />}
      >
        {loading ? (
          <Text className="text-sm text-gray-500 text-center py-10">Loading payments...</Text>
        ) : orders.length === 0 ? (
          <View className="items-center py-16">
            <Ionicons name="checkmark-done-circle-outline" size={56} color="#22C55E" />
            <Text className="text-base font-black text-[#1F130D] mt-3">No pending payments</Text>
          </View>
        ) : orders.map(order => (
          <View key={order._id} className="bg-white border border-[#EAE3DE] rounded-2xl p-4 mb-4">
            <View className="flex-row justify-between mb-3">
              <View>
                <Text className="text-sm font-black text-[#1F130D]">ORD-{String(order._id).slice(-6).toUpperCase()}</Text>
                <Text className="text-sm text-gray-500">{order.serviceType === 'dine-in' ? 'Dine-in' : 'Delivery'}</Text>
              </View>
              <Text className="text-base font-black text-[#B8520B]">ETB {Number(order.totalAmount || 0).toFixed(2)}</Text>
            </View>
            <View className="flex-row items-center mb-4">
              <Ionicons name={order.paymentMethod === 'cash' ? 'cash-outline' : 'swap-horizontal-outline'} size={18} color="#757575" />
              <Text className="text-sm font-bold text-gray-700 ml-2">
                {order.paymentMethod === 'cash' ? 'Cash collected from waiter' : 'Bank/transfer payment'}
              </Text>
            </View>
            <View className="flex-row gap-3">
              <TouchableOpacity onPress={() => approvePayment(order, false)} className="flex-1 py-3 rounded-xl bg-red-50 border border-red-200 items-center">
                <Text className="text-sm font-black text-red-600">Reject</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => approvePayment(order, true)} className="flex-1 py-3 rounded-xl bg-green-600 items-center">
                <Text className="text-sm font-black text-white">Approve & Send to Chef</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
