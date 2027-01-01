import React, { useContext, useEffect, useState, useCallback } from 'react';
import { View, ScrollView, TouchableOpacity, StatusBar, RefreshControl, ActivityIndicator, Alert } from 'react-native';
import { Modal } from '../../components/PhoneFrame';
import { Text, TextInput } from '../../i18n';
import LanguageButton from '../../components/LanguageButton';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import io from 'socket.io-client';
import { BACKEND_URL } from '../../api/backend';
import { askFirst } from '../../utils/dialog';
import { AuthContext } from '../../context/AuthContext';

export default function CashierDashboardScreen({ navigation }) {
  const { logout } = useContext(AuthContext);
  const [activeTab, setActiveTab] = useState('pending');
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState({ name: 'Cashier', email: '', phone: '' });
  const [reportOrder, setReportOrder] = useState(null);
  const [receivedInput, setReceivedInput] = useState('');
  const [reportNote, setReportNote] = useState('');
  const [ledger, setLedger] = useState({ todayTotal: 0, todayCount: 0, receipts: [] });

  const fetchPending = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/cashier/pending`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (response.ok) setOrders(data.orders || []);

      const storedUser = await AsyncStorage.getItem('user');
      if (storedUser) setProfile(JSON.parse(storedUser));

      const ledgerResponse = await fetch(`${BACKEND_URL}/api/orders/cashier/ledger`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const ledgerData = await ledgerResponse.json();
      if (ledgerResponse.ok) setLedger(ledgerData);
    } catch (error) {
      console.error('Cashier pending payments error:', error);
      // The payments already on the screen stay
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchPending();
    // A waiter handing over money appears here straight away
    const socket = io(BACKEND_URL, {
      auth: (send) => AsyncStorage.getItem('token').then((token) => send({ token })),
    });
    socket.on('order_payment_updated', fetchPending);
    // Catch up on anything missed while offline
    socket.on('connect', fetchPending);
    return () => socket.disconnect();
  }, [fetchPending]);

  const confirmPayment = async (order, report) => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/${order._id}/payment-approval`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(report || {})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);

      setReportOrder(null);
      Alert.alert(
        data.reported ? 'Report sent' : 'Payment accepted',
        data.reported
          ? 'The manager and the waiter can now see the missing money.'
          : `ETB ${Number(order.totalAmount || 0).toFixed(2)} added to today's revenue.`
      );
    } catch (error) {
      Alert.alert('Error', error.message || 'Could not update this payment.');
    } finally {
      fetchPending();
    }
  };

  const openReport = (order) => {
    setReceivedInput('');
    setReportNote('');
    setReportOrder(order);
  };

  const sendReport = () => {
    const receivedAmount = Number(receivedInput);
    if (!receivedInput.trim() || !(receivedAmount >= 0) || receivedAmount >= reportOrder.totalAmount) {
      Alert.alert('Check the amount', `Enter the money you received. It must be less than ETB ${reportOrder.totalAmount}.`);
      return;
    }
    const missing = (reportOrder.totalAmount - receivedAmount).toFixed(2);
    askFirst(
      `Report ETB ${missing} missing? The manager and the waiter will see it.`,
      () => confirmPayment(reportOrder, { receivedAmount, note: reportNote }),
      { danger: true }
    );
  };

  const receipts = (ledger.receipts || []).slice(0, 30);

  return (
    <View className="flex-1 bg-[#F8F9FC] items-center">
      <View className="w-full max-w-[440px] flex-1 bg-[#F8F9FC] shadow-2xl border-x border-[#EAE3DE]">
        <StatusBar barStyle="dark-content" backgroundColor="#F8F9FC" />

        {/* Header */}
        <View className="pt-12 px-5 pb-4 bg-white border-b border-[#EAE3DE] flex-row justify-between items-center">
          <View className="flex-row items-center flex-1 pr-2">
            <View className="w-10 h-10 bg-[#FEF7F3] rounded-full border border-[#B8520B]/30 items-center justify-center mr-2.5">
              <Ionicons name="cash" size={18} color="#B8520B" />
            </View>
            <View className="flex-1">
              <Text className="text-base font-black text-[#1F130D]" numberOfLines={1}>Cashier Panel</Text>
              <Text className="text-xs text-gray-500" numberOfLines={1}>{profile.name}</Text>
            </View>
          </View>
          <LanguageButton className="mr-2" />
          <TouchableOpacity onPress={() => askFirst('Do you want to log out?', logout, { danger: true })} className="bg-red-50 px-3 py-2 rounded-xl">
            <Text className="text-xs font-bold text-red-600">Logout</Text>
          </TouchableOpacity>
        </View>

        {/* Tabs */}
        <View className="px-5 pt-4 pb-2 bg-white border-b border-gray-100">
          <View className="flex-row bg-gray-100 p-1 rounded-2xl">
            {[['pending', `Pending (${orders.length})`], ['receipts', 'Receipts']].map(([tab, label]) => (
              <TouchableOpacity
                key={tab}
                accessibilityRole="tab"
                onPress={() => setActiveTab(tab)}
                className={`flex-1 py-3 rounded-xl items-center ${activeTab === tab ? 'bg-white shadow-sm' : ''}`}
              >
                <Text className={`text-sm font-bold ${activeTab === tab ? 'text-[#B8520B]' : 'text-gray-500'}`}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          className="flex-1"
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32 }}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchPending(); }} />}
        >
          {/* Today */}
          <View className="flex-row gap-3 mb-4">
            <View className="flex-1 bg-white rounded-3xl p-4 border border-[#EAE3DE] shadow-xs">
              <View className="flex-row justify-between items-center mb-2">
                <Text className="text-[11px] font-bold text-gray-400 uppercase tracking-wider flex-1">Today's accepted</Text>
                <Ionicons name="wallet-outline" size={16} color="#B8520B" />
              </View>
              <Text className="text-lg font-black text-[#B8520B]">ETB {Number(ledger.todayTotal || 0).toFixed(2)}</Text>
            </View>
            <View className="flex-1 bg-white rounded-3xl p-4 border border-[#EAE3DE] shadow-xs">
              <View className="flex-row justify-between items-center mb-2">
                <Text className="text-[11px] font-bold text-gray-400 uppercase tracking-wider flex-1">Receipts today</Text>
                <Ionicons name="receipt-outline" size={16} color="#E67E22" />
              </View>
              <Text className="text-lg font-black text-[#1F130D]">{ledger.todayCount || 0}</Text>
            </View>
          </View>

          <Text className="text-xs font-bold text-gray-400 uppercase mb-3 ml-1 tracking-wider">
            {activeTab === 'pending' ? 'Money From Waiters' : 'Recent accepted receipts'}
          </Text>

          {loading ? (
            <View className="py-16 items-center justify-center">
              <ActivityIndicator size="large" color="#B8520B" />
            </View>
          ) : (activeTab === 'pending' ? orders : receipts).length === 0 ? (
            <View className="py-16 items-center justify-center bg-white rounded-3xl border border-[#EAE3DE] p-6 shadow-xs">
              <Ionicons name={activeTab === 'pending' ? 'checkmark-done-circle-outline' : 'receipt-outline'} size={36} color="#9E9E9E" style={{ marginBottom: 8 }} />
              <Text className="text-sm font-bold text-gray-600">{activeTab === 'pending' ? 'No pending payments' : 'No receipts yet'}</Text>
              <Text className="text-xs text-gray-400 mt-1 text-center">
                {activeTab === 'pending' ? 'Money sent by waiters will appear here.' : 'Payments you accept will appear here.'}
              </Text>
            </View>
          ) : activeTab === 'pending' ? orders.map((order) => {
            const amount = Number(order.totalAmount || 0).toFixed(2);
            const tableNumber = order.table?.tableNumber || order.tableNumber;
            return (
              <View key={order._id} className="bg-white rounded-3xl p-4 border border-[#B8520B] mb-3 shadow-xs">
                <View className="flex-row justify-between items-center mb-2.5 pb-2.5 border-b border-[#F8F9FC]">
                  <View className="flex-row items-center">
                    <Text className="text-xs font-black text-[#1F130D] bg-[#FEF7F3] px-2.5 py-1 rounded-lg border border-[#B8520B]/20 mr-2">
                      {order.serviceType !== 'dine-in' ? 'Delivery' : tableNumber ? `Table ${tableNumber}` : 'Dine-in'}
                    </Text>
                    <Text className="text-[11px] text-gray-400">#{String(order._id).slice(-6).toUpperCase()}</Text>
                  </View>
                  <View className="px-2.5 py-1 rounded-full bg-[#FEF7F3] border border-[#B8520B]/30">
                    <Text className="text-[10px] font-bold text-[#B8520B]">{order.paymentMethod === 'cash' ? 'Cash' : 'Bank Transfer'}</Text>
                  </View>
                </View>

                <View className="mb-3">
                  {(order.orderItems || []).map((item, index) => (
                    <Text key={index} className="text-xs font-bold text-[#1F130D] py-1">{item.quantity}x {item.name}</Text>
                  ))}
                </View>

                <View className="flex-row justify-between items-center pt-2.5 border-t border-[#F8F9FC] mb-3">
                  <View className="flex-row items-center flex-1 pr-2">
                    <Ionicons name="person-circle-outline" size={18} color="#757575" />
                    <Text className="text-xs font-bold text-gray-600 ml-1.5 flex-1" numberOfLines={1}>
                      {order.paymentCollectedBy?.name || 'online payment'}
                    </Text>
                  </View>
                  <Text className="text-base font-black text-[#B8520B]">ETB {amount}</Text>
                </View>

                <View className="flex-row gap-2">
                  <TouchableOpacity onPress={() => openReport(order)} className="flex-1 py-3 px-2 rounded-xl bg-red-50 border border-red-200 flex-row items-center justify-center active:scale-95">
                    <Ionicons name="alert-circle-outline" size={14} color="#DC2626" style={{ marginRight: 4 }} />
                    <Text className="text-xs font-bold text-red-600">Report Missing</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => askFirst(`Did you receive ETB ${amount} from ${order.paymentCollectedBy?.name || 'the waiter'}?`, () => confirmPayment(order))}
                    className="flex-1 py-3 px-2 rounded-xl bg-[#B8520B] border border-[#B8520B] flex-row items-center justify-center active:scale-95 shadow-md shadow-[#B8520B]/30"
                  >
                    <Ionicons name="checkmark-circle" size={14} color="white" style={{ marginRight: 4 }} />
                    <Text className="text-xs font-bold text-white">Accept Money</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          }) : receipts.map((receipt) => {
            const missing = Number(receipt.expected || 0) - Number(receipt.amount || 0);
            return (
              <View key={receipt.orderId} className="bg-white rounded-3xl p-4 border border-[#EAE3DE] mb-3 shadow-xs">
                <View className="flex-row justify-between items-center mb-2">
                  <Text className="text-xs font-black text-[#1F130D]">#{String(receipt.orderId).slice(-6).toUpperCase()}</Text>
                  <View className={`px-2.5 py-1 rounded-full border ${missing > 0 ? 'bg-red-50 border-red-200' : 'bg-green-50 border-green-200'}`}>
                    <Text className={`text-[10px] font-bold ${missing > 0 ? 'text-red-600' : 'text-green-600'}`}>
                      {missing > 0 ? `ETB ${missing.toFixed(2)} missing` : 'Accepted'}
                    </Text>
                  </View>
                </View>
                <View className="flex-row justify-between items-center">
                  <View className="flex-1 pr-2">
                    <Text className="text-xs font-bold text-gray-600" numberOfLines={1}>{receipt.waiterName || 'Waiter'}</Text>
                    <Text className="text-[11px] text-gray-400 mt-0.5">{receipt.acceptedAt ? new Date(receipt.acceptedAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : ''}</Text>
                  </View>
                  <Text className="text-base font-black text-[#B8520B]">ETB {Number(receipt.amount || 0).toFixed(2)}</Text>
                </View>
              </View>
            );
          })}
        </ScrollView>
      </View>

      {/* Report missing money to the manager and the waiter */}
      <Modal visible={Boolean(reportOrder)} transparent={true} animationType="fade" onRequestClose={() => setReportOrder(null)}>
        <View className="flex-1 bg-black/50 justify-center items-center px-5">
          <View className="bg-white rounded-3xl p-6 w-full max-w-[400px] border border-[#EAE3DE]">
            <Text className="text-lg font-black text-[#1F130D]">Report Missing Money</Text>
            <Text className="text-xs text-gray-500 mt-1 mb-4">
              {reportOrder?.paymentCollectedBy?.name || 'The waiter'} should hand over ETB {Number(reportOrder?.totalAmount || 0).toFixed(2)}. The manager and the waiter will see this report.
            </Text>
            <TextInput
              value={receivedInput}
              onChangeText={setReceivedInput}
              placeholder="Money you received (ETB)"
              placeholderTextColor="#9CA3AF"
              keyboardType="numeric"
              className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-xl px-3 py-2.5 text-sm mb-3"
            />
            <TextInput
              value={reportNote}
              onChangeText={setReportNote}
              placeholder="Message (optional)"
              placeholderTextColor="#9CA3AF"
              multiline
              className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-xl px-3 py-2.5 text-sm mb-4 h-20"
            />
            <View className="flex-row gap-3">
              <TouchableOpacity onPress={() => setReportOrder(null)} className="flex-1 py-3 rounded-xl bg-gray-100 items-center">
                <Text className="text-sm font-bold text-gray-700">Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={sendReport} className="flex-1 py-3 rounded-xl bg-[#B8520B] items-center">
                <Text className="text-sm font-black text-white">Send Report</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
