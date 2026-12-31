import React, { useState, useEffect, useContext } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StatusBar, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import io from 'socket.io-client';
import { BACKEND_URL } from '../../api/backend';
import { AuthContext } from '../../context/AuthContext';

export default function WaiterDashboardScreen({ navigation }) {
  const { user, logout } = useContext(AuthContext);
  const [activeTab, setActiveTab] = useState('menu'); // 'menu', 'status', 'approve'
  
  // Menu Tab State
  const [menuItems, setMenuItems] = useState([]);
  const [cart, setCart] = useState([]);
  
  // Status Tab State
  const [readyOrders, setReadyOrders] = useState([]); // Food ready from kitchen
  const [acceptedOrders, setAcceptedOrders] = useState([]); // Orders waiter accepted
  const [pendingPayments, setPendingPayments] = useState([]); // Money collection status
  
  // Approve Tab State
  const [pendingApprovalOrders, setPendingApprovalOrders] = useState([]);
  
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchMenuItems();
    fetchPendingApprovals();
    fetchReadyOrders();
    fetchPendingPayments();

    // Socket.io for real-time updates
    const socket = io(BACKEND_URL, {
      auth: (send) => AsyncStorage.getItem('token').then((token) => send({ token })),
    });
    const refresh = () => {
      fetchPendingApprovals();
      fetchReadyOrders();
      fetchPendingPayments();
    };
    socket.on('new_order_placed', refresh);
    socket.on('order_payment_updated', refresh);
    socket.on('order_status_updated', refresh);

    return () => socket.disconnect();
  }, []);

  const fetchMenuItems = async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/menu`);
      const data = await response.json();
      setMenuItems(Array.isArray(data) ? data : data.menuItems || []);
    } catch (error) {
      console.error('Menu fetch error:', error);
    }
  };

  const fetchPendingApprovals = async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/cashier/pending`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      const orders = data.orders || [];
      setPendingApprovalOrders(orders.filter(o => o.paymentStatus === 'Pending'));
    } catch (error) {
      console.error('Pending approvals fetch error:', error);
    }
  };

  const fetchReadyOrders = async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/waiter/active`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      const orders = Array.isArray(data) ? data : data.orders || [];
      
      setReadyOrders(orders.filter(o => o.status === 'Ready'));
      setAcceptedOrders(orders.filter(o => o.status === 'Preparing' || o.status === 'Confirmed'));
    } catch (error) {
      console.error('Ready orders fetch error:', error);
    }
  };

  const fetchPendingPayments = async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/cashier/pending`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      setPendingPayments(data.orders || []);
    } catch (error) {
      console.error('Pending payments fetch error:', error);
    }
  };

  const addToCart = (item) => {
    const existing = cart.find(c => c.id === item._id);
    if (existing) {
      setCart(cart.map(c => c.id === item._id ? { ...c, quantity: c.quantity + 1 } : c));
    } else {
      setCart([...cart, { id: item._id, name: item.name, price: item.price, quantity: 1 }]);
    }
    Alert.alert('Added to Cart', `${item.name} added`);
  };

  const placeWaiterOrder = async () => {
    if (cart.length === 0) {
      Alert.alert('Empty Cart', 'Please add items first');
      return;
    }

    try {
      setLoading(true);
      const token = await AsyncStorage.getItem('token');
      const totalAmount = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
      
      const payload = {
        serviceType: 'dine-in',
        orderItems: cart.map(c => ({ menuItem: c.id, name: c.name, quantity: c.quantity, unitPrice: c.price })),
        totalAmount,
        paymentMethod: 'cash',
        paymentStatus: 'Approved' // Waiter orders go directly to kitchen
      };

      const response = await fetch(`${BACKEND_URL}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload)
      });

      if (!response.ok) throw new Error((await response.json()).message || 'Order failed');
      
      Alert.alert('Order Placed!', 'Your order went directly to the kitchen');
      setCart([]);
      fetchReadyOrders(); // Refresh
    } catch (error) {
      Alert.alert('Order Failed', error.message);
    } finally {
      setLoading(false);
    }
  };

  const acceptReadyOrder = async (orderId) => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/${orderId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: 'Served' })
      });
      
      if (!response.ok) throw new Error((await response.json()).message);
      Alert.alert('Accepted!', 'Order marked as served');
      fetchReadyOrders();
    } catch (error) {
      Alert.alert('Error', error.message || 'Could not accept order');
    }
  };

  const approveCustomerOrder = async (orderId) => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/${orderId}/payment-approval`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          approved: true,
          approverId: user?.id,
          cashierName: user?.name || 'Waiter'
        })
      });
      
      if (!response.ok) throw new Error((await response.json()).message);
      Alert.alert('Approved!', 'Order sent to kitchen');
      fetchPendingApprovals();
      fetchReadyOrders();
    } catch (error) {
      Alert.alert('Error', error.message || 'Could not approve order');
    }
  };

  return (
    <View className="flex-1 bg-[#F8F9FC]">
      <StatusBar barStyle="dark-content" />
      
      {/* Header */}
      <View className="pt-12 px-5 pb-4 bg-white border-b border-[#EAE3DE]">
        <View className="flex-row justify-between items-center">
          <Text className="text-xl font-black text-[#1F130D]">Waiter Panel</Text>
          <TouchableOpacity onPress={logout} className="bg-red-50 px-3 py-2 rounded-xl">
            <Text className="text-xs font-bold text-red-600">Logout</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Tab Selector */}
      <View className="px-5 pt-4 pb-2 bg-white border-b border-gray-100">
        <View className="flex-row bg-gray-100 p-1 rounded-2xl">
          <TouchableOpacity 
            onPress={() => setActiveTab('menu')}
            className={`flex-1 py-2.5 rounded-xl items-center ${activeTab === 'menu' ? 'bg-white shadow-sm' : ''}`}
          >
            <Text className={`text-xs font-bold ${activeTab === 'menu' ? 'text-[#B8520B]' : 'text-gray-500'}`}>
              Menu
            </Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            onPress={() => setActiveTab('status')}
            className={`flex-1 py-2.5 rounded-xl items-center ${activeTab === 'status' ? 'bg-white shadow-sm' : ''}`}
          >
            <Text className={`text-xs font-bold ${activeTab === 'status' ? 'text-[#B8520B]' : 'text-gray-500'}`}>
              Status ({readyOrders.length})
            </Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            onPress={() => setActiveTab('approve')}
            className={`flex-1 py-2.5 rounded-xl items-center ${activeTab === 'approve' ? 'bg-white shadow-sm' : ''}`}
          >
            <Text className={`text-xs font-bold ${activeTab === 'approve' ? 'text-[#B8520B]' : 'text-gray-500'}`}>
              Approve ({pendingApprovalOrders.length})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Tab Content */}
      <ScrollView className="flex-1 px-5 pt-4 pb-20">
        
        {/* MENU TAB */}
        {activeTab === 'menu' && (
          <>
            <Text className="text-xs font-bold text-gray-400 uppercase mb-3">Order Food (Goes to Kitchen Directly)</Text>
            {menuItems.map((item, idx) => (
              <View key={idx} className="bg-white rounded-2xl p-4 mb-3 border border-gray-200">
                <View className="flex-row justify-between items-center">
                  <View className="flex-1">
                    <Text className="text-sm font-bold text-[#1F130D]">{item.name}</Text>
                    <Text className="text-xs text-gray-500 mt-1">{item.description}</Text>
                    <Text className="text-sm font-bold text-[#B8520B] mt-2">Birr {item.price}</Text>
                  </View>
                  <TouchableOpacity 
                    onPress={() => addToCart(item)}
                    className="bg-[#B8520B] px-4 py-2 rounded-xl"
                  >
                    <Text className="text-xs font-bold text-white">Add</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
            
            {cart.length > 0 && (
              <View className="bg-white rounded-2xl p-4 mt-4 border-2 border-[#B8520B]">
                <Text className="text-sm font-bold mb-2">Cart ({cart.length} items)</Text>
                {cart.map((c, i) => (
                  <Text key={i} className="text-xs text-gray-600">{c.quantity}x {c.name} - Birr {c.price * c.quantity}</Text>
                ))}
                <TouchableOpacity 
                  onPress={placeWaiterOrder}
                  disabled={loading}
                  className="bg-[#B8520B] py-3 rounded-xl mt-3 items-center"
                >
                  {loading ? <ActivityIndicator color="white" /> : <Text className="text-white font-bold">Place Order</Text>}
                </TouchableOpacity>
              </View>
            )}
          </>
        )}

        {/* STATUS TAB */}
        {activeTab === 'status' && (
          <>
            <Text className="text-xs font-bold text-gray-400 uppercase mb-3">Food Ready (From Kitchen)</Text>
            {readyOrders.length === 0 ? (
              <View className="bg-gray-100 p-6 rounded-2xl items-center">
                <Text className="text-sm text-gray-500">No food ready yet</Text>
              </View>
            ) : readyOrders.map((order, idx) => (
              <View key={idx} className="bg-orange-50 border-2 border-[#B8520B] rounded-2xl p-4 mb-3">
                <Text className="text-sm font-bold">🔔 Table {order.table?.tableNumber || order.tableNumber || 'N/A'}</Text>
                <Text className="text-xs text-gray-600 mt-1">Order #{String(order._id).slice(-6)}</Text>
                <TouchableOpacity 
                  onPress={() => acceptReadyOrder(order._id)}
                  className="bg-[#B8520B] py-2 rounded-xl mt-3"
                >
                  <Text className="text-white font-bold text-center text-xs">Accept & Serve</Text>
                </TouchableOpacity>
              </View>
            ))}

            <Text className="text-xs font-bold text-gray-400 uppercase mb-3 mt-6">Accepted Orders</Text>
            {acceptedOrders.map((order, idx) => (
              <View key={idx} className="bg-green-50 border border-green-200 rounded-2xl p-4 mb-3">
                <Text className="text-sm font-bold">✅ Table {order.table?.tableNumber || order.tableNumber || 'N/A'}</Text>
                <Text className="text-xs text-gray-600">Status: {order.status}</Text>
              </View>
            ))}

            <Text className="text-xs font-bold text-gray-400 uppercase mb-3 mt-6">Payment Status</Text>
            {pendingPayments.map((order, idx) => (
              <View key={idx} className="bg-yellow-50 border border-yellow-200 rounded-2xl p-4 mb-3">
                <Text className="text-sm font-bold">💰 Table {order.table?.tableNumber || order.tableNumber || 'N/A'}</Text>
                <Text className="text-xs text-gray-600">Payment: {order.paymentStatus || 'Not Accepted'}</Text>
                <Text className="text-xs font-bold text-[#B8520B] mt-1">Birr {order.totalAmount}</Text>
              </View>
            ))}
          </>
        )}

        {/* APPROVE TAB */}
        {activeTab === 'approve' && (
          <>
            <Text className="text-xs font-bold text-gray-400 uppercase mb-3">Customer Orders Waiting Approval</Text>
            {pendingApprovalOrders.length === 0 ? (
              <View className="bg-gray-100 p-6 rounded-2xl items-center">
                <Text className="text-sm text-gray-500">No orders pending approval</Text>
              </View>
            ) : pendingApprovalOrders.map((order, idx) => (
              <View key={idx} className="bg-white border border-gray-200 rounded-2xl p-4 mb-3">
                <Text className="text-sm font-bold">Customer Order #{String(order._id).slice(-6)}</Text>
                <Text className="text-xs text-gray-600 mt-1">Table: {order.table?.tableNumber || order.tableNumber || 'N/A'}</Text>
                <Text className="text-xs text-gray-600">Items: {order.orderItems?.length || 0}</Text>
                <Text className="text-sm font-bold text-[#B8520B] mt-2">Total: Birr {order.totalAmount}</Text>
                <TouchableOpacity 
                  onPress={() => approveCustomerOrder(order._id)}
                  className="bg-green-600 py-2 rounded-xl mt-3"
                >
                  <Text className="text-white font-bold text-center text-xs">Approve & Send to Kitchen</Text>
                </TouchableOpacity>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}
