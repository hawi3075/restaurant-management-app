import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StatusBar, RefreshControl, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { BACKEND_URL } from '../../api/backend';

export default function CashierDashboardScreen({ navigation }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState({ name: 'Cashier', email: '', phone: '' });
  const [ledger, setLedger] = useState({ todayTotal: 0, todayCount: 0, receipts: [] });

  const fetchPending = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/cashier/pending`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      setOrders(response.ok ? (data.orders || []) : []);

      const storedUser = await AsyncStorage.getItem('user');
      if (storedUser) setProfile(JSON.parse(storedUser));

      const ledgerResponse = await fetch(`${BACKEND_URL}/api/orders/cashier/ledger`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const ledgerData = await ledgerResponse.json();
      if (ledgerResponse.ok) setLedger(ledgerData);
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
          waiterId: order.waiter?._id || order.waiter || null,
          waiterName: order.waiter?.name || 'Waiter',
          cashierName: user?.name || 'Cashier',
          paymentReference: order.paymentReference || `${order.paymentMethod || 'manual'}-${order._id}`
        })
      });
      if (response.ok) {
        setOrders(current => current.filter(item => item._id !== order._id));
        Alert.alert(
          approved ? 'Payment accepted' : 'Payment rejected',
          `ETB ${Number(order.totalAmount || 0).toFixed(2)} ${approved ? 'accepted and sent to the kitchen.' : 'was not accepted.'}`
        );
        fetchPending();
      } else {
        Alert.alert('Error', (await response.json()).message || 'Could not update this payment.');
      }
    } catch (error) {
      console.error('Payment approval error:', error);
    }
  };

  return (
    <View className="flex-1 bg-[#F8F9FC]">
      <StatusBar barStyle="dark-content" />
      <View className="px-5 pt-12 pb-4 bg-white border-b border-[#EAE3DE]">
        <Text className="text-xs font-bold text-[#B8520B] uppercase">Mead Operations</Text>
        <Text className="text-2xl font-black text-[#1F130D]">Cashier Profile</Text>
        <View className="mt-3 flex-row items-center">
          <View className="w-12 h-12 rounded-full bg-[#FEF7F3] border border-[#E8CDBB] items-center justify-center mr-3">
            <Text className="text-lg font-black text-[#B8520B]">{profile.name?.[0]?.toUpperCase() || 'C'}</Text>
          </View>
          <View>
            <Text className="text-sm font-black text-[#1F130D]">{profile.name}</Text>
            <Text className="text-xs text-gray-500">{profile.email || 'Cashier account'}</Text>
          </View>
        </View>
      </View>
      <View className="px-5 pt-4">
        <View className="flex-row gap-3">
          <View className="flex-1 bg-[#FEF7F3] border border-[#E8CDBB] rounded-2xl p-4">
            <Text className="text-[10px] font-bold text-[#B8520B] uppercase">Today's accepted</Text>
            <Text className="text-lg font-black text-[#1F130D]">ETB {Number(ledger.todayTotal || 0).toFixed(2)}</Text>
          </View>
          <View className="flex-1 bg-white border border-[#EAE3DE] rounded-2xl p-4">
            <Text className="text-[10px] font-bold text-gray-500 uppercase">Receipts today</Text>
            <Text className="text-lg font-black text-[#1F130D]">{ledger.todayCount || 0}</Text>
          </View>
        </View>
      </View>
      <ScrollView
        className="flex-1 px-5 pt-5"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchPending(); }} />}
      >
        {ledger.receipts?.length > 0 && (
          <View className="mb-4">
            <Text className="text-xs font-bold text-gray-500 uppercase mb-2">Recent accepted receipts</Text>
            {ledger.receipts.slice(0, 5).map(receipt => (
              <View key={receipt.orderId} className="bg-white border border-[#EAE3DE] rounded-xl p-3 mb-2">
                <View className="flex-row justify-between">
                  <Text className="text-xs font-black text-[#1F130D]">ORD-{String(receipt.orderId).slice(-6).toUpperCase()}</Text>
                  <Text className="text-xs font-black text-[#B8520B]">ETB {Number(receipt.amount || 0).toFixed(2)}</Text>
                </View>
                <Text className="text-xs text-gray-500 mt-1">From {receipt.waiterName || 'Waiter'} · Accepted {receipt.acceptedAt ? new Date(receipt.acceptedAt).toLocaleString() : ''}</Text>
              </View>
            ))}
          </View>
        )}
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
