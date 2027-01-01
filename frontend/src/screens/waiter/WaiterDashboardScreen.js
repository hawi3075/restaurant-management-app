import React, { useState, useEffect, useContext, useRef } from 'react';
import { View, TouchableOpacity, ScrollView, StatusBar, ActivityIndicator, Alert, Image } from 'react-native';
import { Modal } from '../../components/PhoneFrame';
import { Text, TextInput } from '../../i18n';
import LanguageButton from '../../components/LanguageButton';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import io from 'socket.io-client';
import { BACKEND_URL, resolveImage } from '../../api/backend';
import { AuthContext } from '../../context/AuthContext';
import OrderFoods from '../../components/OrderFoods';
import WaiterMoneyReports, { reportPlace } from './WaiterMoneyReports';
import { askFirst } from '../../utils/dialog';

const placeOf = (order) =>
  reportPlace({ serviceType: order.serviceType, table: order.tableNumber || order.table?.tableNumber });

export default function WaiterDashboardScreen({ navigation }) {
  const { user, logout } = useContext(AuthContext);
  const orderFormScroll = useRef(null);
  const [activeTab, setActiveTab] = useState('menu'); // 'menu', 'status', 'approve', 'money'
  
  // Menu Tab State
  const [menuItems, setMenuItems] = useState([]);
  const [cart, setCart] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  
  // Order Form Modal State
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [tableNumber, setTableNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  
  
  // Status Tab State
  const [readyOrders, setReadyOrders] = useState([]); // Food ready from kitchen
  const [acceptedOrders, setAcceptedOrders] = useState([]); // Orders waiter accepted
  const [pendingPayments, setPendingPayments] = useState([]); // Money collection status
  const [servedOrders, setServedOrders] = useState([]); // Served since the page opened, so they stay in view
  const [audit, setAudit] = useState(null); // This waiter's money for today
  const [moneyReports, setMoneyReports] = useState({ reports: [], missing: 0, unseen: 0 }); // Shortages from the cashier
  const [seenNotices, setSeenNotices] = useState([]); // Notifications the waiter has opened
  
  // Approve Tab State
  const [pendingApprovalOrders, setPendingApprovalOrders] = useState([]);
  
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchMenuItems();
    fetchPendingApprovals();
    fetchReadyOrders();
    fetchPendingPayments();
    fetchAudit();
    fetchMoneyReports();

    // Socket.io for real-time updates
    const socket = io(BACKEND_URL, {
      auth: (send) => AsyncStorage.getItem('token').then((token) => send({ token })),
    });
    
    const refresh = () => {
      fetchPendingApprovals();
      fetchReadyOrders();
      fetchPendingPayments();
      fetchAudit();
    };
    socket.on('new_order_placed', refresh);
    socket.on('order_status_updated', refresh);
    socket.on('food_picked_up', refresh);
    socket.on('order_payment_updated', () => {
      refresh();
      fetchMoneyReports();
    });
    // Catch up on anything missed while offline
    socket.on('connect', () => {
      refresh();
      fetchMoneyReports();
    });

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
      const response = await fetch(`${BACKEND_URL}/api/orders/waiter/approvals`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      setPendingApprovalOrders(data.orders || []);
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
      const response = await fetch(`${BACKEND_URL}/api/orders/waiter/payments`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      setPendingPayments(data.orders || []);
    } catch (error) {
      console.error('Pending payments fetch error:', error);
    }
  };

  const fetchAudit = async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/waiter/audit`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (response.ok) setAudit(data.audit);
    } catch (error) {
      console.error('Audit fetch error:', error);
    }
  };

  const fetchMoneyReports = async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/waiter/reports`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (response.ok) setMoneyReports(data);
    } catch (error) {
      console.error('Money reports fetch error:', error);
    }
  };

  const openMoneyReports = async () => {
    setActiveTab('money');
    await fetchMoneyReports();
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/waiter/reports/seen`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` }
      });
      // The NEW labels stay until the page is loaded again
      if (response.ok) setMoneyReports(prev => ({ ...prev, unseen: 0 }));
    } catch (error) {
      console.error('Money reports seen error:', error);
    }
  };

  // Sends a change for one order, then reloads the lists
  const updateOrder = async (orderId, action, body = {}) => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/orders/${orderId}/${action}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      return data.order || true;
    } catch (error) {
      Alert.alert('Error', error.message || 'Could not update this order');
      return false;
    } finally {
      fetchPendingApprovals();
      fetchReadyOrders();
      fetchPendingPayments();
      fetchAudit();
    }
  };

  const addToCart = (item) => {
    const existing = cart.find(c => c.id === item._id);
    if (existing) {
      setCart(cart.map(c => c.id === item._id ? { ...c, quantity: c.quantity + 1 } : c));
    } else {
      setCart([...cart, { id: item._id, name: item.name, price: item.price, quantity: 1 }]);
    }
  };

  const removeFromCart = (itemId) => {
    const existing = cart.find(c => c.id === itemId);
    if (existing && existing.quantity > 1) {
      setCart(cart.map(c => c.id === itemId ? { ...c, quantity: c.quantity - 1 } : c));
    } else {
      setCart(cart.filter(c => c.id !== itemId));
    }
  };

  const openOrderForm = () => {
    if (cart.length === 0) {
      Alert.alert('Empty Cart', 'Please add items first');
      return;
    }
    setShowOrderForm(true);
  };

  const placeWaiterOrder = async () => {
    if (!tableNumber.trim()) {
      Alert.alert('Required', 'Please enter table number');
      return;
    }

    try {
      setLoading(true);
      const token = await AsyncStorage.getItem('token');
      const totalAmount = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
      
      const payload = {
        tableNumber: tableNumber.trim(),
        customerName: customerName.trim() || 'Walk-in Customer',
        specialInstructions: specialInstructions.trim(),
        serviceType: 'dine-in',
        orderItems: cart.map(c => ({ menuItem: c.id, name: c.name, quantity: c.quantity, unitPrice: c.price })),
        totalAmount,
        paymentMethod: 'cash'
      };

      const response = await fetch(`${BACKEND_URL}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload)
      });

      if (!response.ok) throw new Error((await response.json()).message || 'Order failed');
      
      // Clear form and cart
      setCart([]);
      const table = tableNumber.trim();
      setTableNumber('');
      setCustomerName('');
      setSpecialInstructions('');
      setShowOrderForm(false);
      
      setActiveTab('status');
      Alert.alert('Order Successful!', `The order for table ${table} has been sent to the kitchen.`);
      
      // Refresh orders
      fetchReadyOrders();
      fetchPendingPayments();
    } catch (error) {
      Alert.alert('Order Failed', error.message);
    } finally {
      setLoading(false);
    }
  };

  // Tells the chef that this waiter took the food from the kitchen
  const pickUpFood = (order) => {
    askFirst(
      `Did you take the food for ${placeOf(order)} from the kitchen?`,
      () => updateOrder(order._id, 'pick-up')
    );
  };

  const serveFood = (order) => {
    askFirst('Did you serve this food to the customer?', async () => {
      if (await updateOrder(order._id, 'status', { status: 'Served' })) {
        setServedOrders(prev => [order, ...prev.filter(o => o._id !== order._id)]);
      }
    });
  };

  // The customer paid the waiter. This sends the order and amount to the cashier.
  const collectPayment = (order) => {
    if (order.paymentStatus !== 'Pending') return;
    askFirst(
      `Did you receive ETB ${order.totalAmount} for this order? It will be sent to the cashier.`,
      () => updateOrder(order._id, 'collect-payment')
    );
  };

  const approveCustomerOrder = (orderId) => {
    askFirst('Do you want to approve this order and send it to the kitchen?', async () => {
      if (await updateOrder(orderId, 'approve')) Alert.alert('Approved!', 'Order sent to kitchen');
    });
  };

  const categories = ['All', ...new Set(menuItems.map(item => item.category).filter(Boolean))];
  const filteredMenuItems = selectedCategory === 'All' 
    ? menuItems 
    : menuItems.filter(item => item.category === selectedCategory);

  // Notifications come from the orders that still need the waiter, so they are
  // also there after a refresh and go away once the order is handled.
  const newApprovals = pendingApprovalOrders.filter(o => !seenNotices.includes(`approve-${o._id}`));
  const newReady = readyOrders.filter(o => !o.pickedUpAt && !seenNotices.includes(`ready-${o._id}`));
  const openTab = (tab) => {
    setActiveTab(tab);
    const opened = tab === 'approve'
      ? newApprovals.map(o => `approve-${o._id}`)
      : newReady.map(o => `ready-${o._id}`);
    setSeenNotices(prev => [...prev, ...opened]);
  };
  const notices = [
    newApprovals.length > 0 && {
      tab: 'approve',
      icon: 'receipt',
      title: newApprovals.length === 1 ? `New order, ${placeOf(newApprovals[0])}` : `${newApprovals.length} new orders`,
      text: 'Waiting for your approval. Tap to see.',
    },
    newReady.length > 0 && {
      tab: 'status',
      icon: 'restaurant',
      title: newReady.length === 1 ? `Food is ready, ${placeOf(newReady[0])}` : `${newReady.length} foods are ready`,
      text: 'Please pick up from the kitchen. Tap to see.',
    },
  ].filter(Boolean);

  // Food that was just served keeps its place and shows SERVED. An order that
  // is no longer waiting for payment was approved by the cashier.
  const justServed = servedOrders.map(order => ({
    ...order,
    status: 'Served',
    paymentStatus: pendingPayments.find(o => o._id === order._id)?.paymentStatus || 'Approved',
  }));
  const isServed = (order) => servedOrders.some(o => o._id === order._id);
  const readyAndServed = [...readyOrders.filter(o => !isServed(o)), ...justServed]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const cartTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <View className="flex-1 bg-gray-200 items-center">
      <View className="w-full max-w-[440px] flex-1 bg-[#F8F9FC] shadow-2xl border-x border-gray-300">
        <StatusBar barStyle="dark-content" />
        
        {/* Header */}
        <View className="pt-12 px-5 pb-4 bg-white border-b border-[#EAE3DE]">
          <View className="flex-row justify-between items-center">
            <View className="flex-1">
              <Text className="text-xl font-black text-[#1F130D]">Waiter Panel</Text>
              <Text className="text-xs text-gray-500 mt-0.5">{user?.name || 'Waiter'}</Text>
            </View>
            <LanguageButton className="mr-2" />
            <TouchableOpacity
              onPress={openMoneyReports}
              accessibilityLabel="Messages from cashier"
              className="w-9 h-9 rounded-xl bg-[#FEF7F3] border border-[#E8CDBB] items-center justify-center mr-2"
            >
              <Ionicons name={moneyReports.unseen > 0 ? 'notifications' : 'notifications-outline'} size={18} color="#B8520B" />
              {moneyReports.unseen > 0 && (
                <View className="absolute -top-1.5 -right-1.5 bg-red-500 rounded-full w-5 h-5 items-center justify-center">
                  <Text className="text-white text-xs font-bold">{moneyReports.unseen}</Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => askFirst('Do you want to log out?', logout, { danger: true })} className="bg-red-50 px-3 py-2 rounded-xl">
              <Text className="text-xs font-bold text-red-600">Logout</Text>
            </TouchableOpacity>
          </View>
        </View>

      {/* Tab Selector */}
      <View className="px-5 pt-4 pb-2 bg-white border-b border-gray-100">
        <View className="flex-row bg-gray-100 p-1 rounded-2xl">
          <TouchableOpacity 
            onPress={() => setActiveTab('menu')}
            className={`flex-1 py-3 rounded-xl items-center ${activeTab === 'menu' ? 'bg-white shadow-sm' : ''}`}
          >
            <Text className={`text-sm font-bold ${activeTab === 'menu' ? 'text-[#B8520B]' : 'text-gray-500'}`}>
              Menu
            </Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            onPress={() => openTab('status')}
            className={`flex-1 py-3 rounded-xl items-center relative ${activeTab === 'status' ? 'bg-white shadow-sm' : ''}`}
          >
            <Text className={`text-sm font-bold ${activeTab === 'status' ? 'text-[#B8520B]' : 'text-gray-500'}`}>
              Status ({readyOrders.length})
            </Text>
            {newReady.length > 0 && (
              <View className="absolute -top-1 -right-1 bg-red-500 rounded-full min-w-[20px] h-5 px-1 items-center justify-center">
                <Text className="text-white text-xs font-bold">{newReady.length}</Text>
              </View>
            )}
          </TouchableOpacity>
          
          <TouchableOpacity 
            onPress={() => openTab('approve')}
            className={`flex-1 py-3 rounded-xl items-center relative ${activeTab === 'approve' ? 'bg-white shadow-sm' : ''}`}
          >
            <Text className={`text-sm font-bold ${activeTab === 'approve' ? 'text-[#B8520B]' : 'text-gray-500'}`}>
              Approve ({pendingApprovalOrders.length})
            </Text>
            {newApprovals.length > 0 && (
              <View className="absolute -top-1 -right-1 bg-red-500 rounded-full min-w-[20px] h-5 px-1 items-center justify-center">
                <Text className="text-white text-xs font-bold">{newApprovals.length}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* New order and food ready notices, shown on every tab */}
      {notices.map((notice) => (
        <TouchableOpacity
          key={notice.tab}
          onPress={() => openTab(notice.tab)}
          className="mx-5 mt-3 bg-[#FEF7F3] border border-[#B8520B] rounded-xl p-3 flex-row items-center"
        >
          <View className="w-9 h-9 rounded-full bg-[#B8520B] items-center justify-center">
            <Ionicons name={notice.icon} size={17} color="white" />
          </View>
          <View className="flex-1 ml-3">
            <Text className="text-sm font-black text-[#B8520B]">{notice.title}</Text>
            <Text className="text-xs text-gray-600 mt-0.5">{notice.text}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#B8520B" />
        </TouchableOpacity>
      ))}

      {/* Missing money notice from the cashier */}
      {moneyReports.unseen > 0 && (
        <TouchableOpacity
          onPress={openMoneyReports}
          className="mx-5 mt-3 bg-red-50 border border-red-200 rounded-xl p-3 flex-row items-center"
        >
          <Ionicons name="alert-circle" size={22} color="#DC2626" />
          <View className="flex-1 ml-2">
            <Text className="text-sm font-black text-red-600">
              ETB {Number(moneyReports.reports[0].missing).toFixed(2)} missing, {reportPlace(moneyReports.reports[0])}
            </Text>
            <Text className="text-xs text-gray-600 mt-0.5">
              The cashier received ETB {Number(moneyReports.reports[0].received).toFixed(2)} of ETB {Number(moneyReports.reports[0].expected).toFixed(2)}. Tap to see.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#DC2626" />
        </TouchableOpacity>
      )}

      {/* Tab Content */}
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets className="flex-1" contentContainerClassName="px-5 pt-4 pb-24">

        {/* MONEY REPORTS PAGE */}
        {activeTab === 'money' && (
          <WaiterMoneyReports
            reports={moneyReports.reports}
            missing={moneyReports.missing}
            onBack={() => setActiveTab('status')}
          />
        )}
        
        {/* MENU TAB */}
        {activeTab === 'menu' && (
          <>
            <Text className="text-xs font-bold text-gray-400 uppercase mb-3 tracking-wider">Order Food (Goes to Kitchen)</Text>
            
            {/* Category Filter */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4">
              {categories.map((cat, idx) => (
                <TouchableOpacity 
                  key={idx}
                  onPress={() => setSelectedCategory(cat)}
                  className={`px-4 py-2 rounded-xl mr-2 border ${selectedCategory === cat ? 'bg-[#B8520B] border-[#B8520B]' : 'bg-white border-gray-200'}`}
                >
                  <Text className={`text-xs font-bold ${selectedCategory === cat ? 'text-white' : 'text-gray-600'}`}>
                    {cat}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Menu Items Grid - 2 Cards Per Row */}
            <View className="flex-row flex-wrap justify-between">
              {filteredMenuItems.map((item, idx) => {
                const inCart = cart.find(c => c.id === item._id);
                return (
                  <View key={idx} className="w-[48%] bg-white rounded-2xl mb-3 overflow-hidden border border-[#EAE3DE] shadow-sm">
                    <Image 
                      source={{ uri: resolveImage(item.image || item.imageUrl) || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400' }}
                      className="w-full h-32 bg-gray-100"
                      resizeMode="cover"
                    />
                    <View className="p-3">
                      <View className="flex-row justify-between items-start mb-1">
                        <Text className="text-xs font-black text-[#1F130D] flex-1" numberOfLines={1}>{item.name}</Text>
                        <View className="flex-row items-center ml-1">
                          <Ionicons name="star" size={10} color="#F59E0B" />
                          <Text className="text-[9px] font-bold text-gray-600 ml-0.5">{item.rating || '4.5'}</Text>
                        </View>
                      </View>
                      
                      <Text className="text-[9px] text-gray-500 mb-2" numberOfLines={2}>
                        {item.description || 'Freshly prepared with quality ingredients'}
                      </Text>
                      
                      <View className="flex-row items-center mb-2">
                        <View className="bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-md">
                          <Text className="text-[8px] font-bold text-orange-600">Spice: {item.spicyLevel || 'Regular'}</Text>
                        </View>
                      </View>
                      
                      <Text className="text-sm font-black text-[#1F130D] mb-2">ETB {item.price}.00</Text>
                      
                      <View className="flex-row items-center space-x-1">
                        <TouchableOpacity 
                          className="w-7 h-7 bg-gray-100 rounded-lg items-center justify-center border border-gray-200"
                        >
                          <Ionicons name="information-circle-outline" size={14} color="#757575" />
                        </TouchableOpacity>
                        
                        {inCart ? (
                          <View className="flex-1 flex-row items-center justify-between bg-[#FEF7F3] rounded-lg border border-[#B8520B]/30 px-1 py-1">
                            <TouchableOpacity 
                              onPress={() => removeFromCart(item._id)}
                              className="w-6 h-6 items-center justify-center"
                            >
                              <Ionicons name="remove" size={12} color="#B8520B" />
                            </TouchableOpacity>
                            <Text className="text-[10px] font-bold text-[#1F130D]">{inCart.quantity}</Text>
                            <TouchableOpacity 
                              onPress={() => addToCart(item)}
                              className="w-6 h-6 items-center justify-center"
                            >
                              <Ionicons name="add" size={12} color="#B8520B" />
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <TouchableOpacity 
                            onPress={() => addToCart(item)}
                            className="flex-1 bg-white border border-gray-200 rounded-lg items-center justify-center h-7"
                          >
                            <Ionicons name="cart-outline" size={14} color="#757575" />
                          </TouchableOpacity>
                        )}
                        
                        <TouchableOpacity 
                          onPress={() => {
                            addToCart(item);
                            // Auto scroll to cart or show quick checkout
                          }}
                          className="flex-1 bg-[#B8520B] rounded-lg items-center justify-center h-7 flex-row"
                        >
                          <Ionicons name="flash" size={11} color="white" />
                          <Text className="text-[9px] font-bold text-white ml-1">Order</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          </>
        )}

        {/* STATUS TAB */}
        {activeTab === 'status' && (
          <>
            <Text className="text-sm font-bold text-gray-400 uppercase mb-4 tracking-wider">Order Status</Text>
            
            {/* Combined Order Status Display */}
            {readyAndServed.length === 0 && acceptedOrders.length === 0 && pendingPayments.length === 0 ? (
              <View className="bg-gray-100 p-8 rounded-2xl items-center">
                <Ionicons name="checkmark-circle-outline" size={48} color="#9CA3AF" />
                <Text className="text-base text-gray-500 mt-3">No active orders</Text>
              </View>
            ) : (
              <>
                {/* All Orders Combined */}
                {[...readyAndServed, ...acceptedOrders, ...pendingPayments]
                  .filter((order, index, self) => 
                    index === self.findIndex(o => o._id === order._id)
                  )
                  .map((order) => (
                    <View key={order._id} className="bg-white border-2 border-gray-200 rounded-2xl p-5 mb-4 shadow-sm">
                      {/* Table & Order Info */}
                      <View className="flex-row justify-between items-center mb-4">
                        <View className="flex-1 pr-2">
                          <Text className="text-xl font-black text-[#1F130D]">
                            {order.serviceType === 'delivery' ? '🛵 Delivery' : `🍽️ Table ${order.tableNumber || order.table?.tableNumber || 'N/A'}`}
                          </Text>
                          <Text className="text-sm text-gray-500 mt-1">
                            Order #{String(order._id).slice(-6)}
                          </Text>
                        </View>
                        <Text className="text-lg font-black text-[#B8520B]">
                          ETB {order.totalAmount}
                        </Text>
                      </View>

                      {/* Two Status Lines */}
                      <View className="space-y-3">
                        {/* Line 1: Food Status - updated by the chef */}
                        <View className="bg-blue-50 border-2 border-blue-200 rounded-xl p-3">
                          <View className="flex-row items-center justify-between">
                            <Text className="text-xs font-bold text-blue-600 uppercase">Food Status</Text>
                            <View className={`px-3 py-1.5 rounded-lg ${
                              order.status === 'Ready' ? (order.pickedUpAt ? 'bg-[#B8520B]' : 'bg-green-500') :
                              order.status === 'Preparing' ? 'bg-yellow-500' :
                              order.status === 'Confirmed' ? 'bg-blue-500' :
                              order.status === 'Served' ? 'bg-purple-500' :
                              'bg-gray-500'
                            }`}>
                              <Text className="text-sm font-black text-white">
                                {order.status === 'Ready' ? (order.pickedUpAt ? '✓ PICKED UP' : '✓ READY') :
                                 order.status === 'Preparing' ? '🔥 COOKING' :
                                 order.status === 'Confirmed' ? '📋 CONFIRMED' :
                                 order.status === 'Served' ? '✓ SERVED' :
                                 order.status}
                              </Text>
                            </View>
                          </View>
                        </View>

                        {/* Line 2: Payment Status - CLICKABLE */}
                        <TouchableOpacity 
                          onPress={() => collectPayment(order)}
                          disabled={order.paymentStatus !== 'Pending'}
                          className="bg-orange-50 border-2 border-orange-200 rounded-xl p-3 active:bg-orange-100"
                        >
                          <View className="flex-row items-center justify-between">
                            <Text className="text-xs font-bold text-orange-600 uppercase">{order.paymentStatus === 'Pending' ? 'Payment (Tap When Received)' : 'Payment'}</Text>
                            <View className={`px-3 py-1.5 rounded-lg ${
                              order.paymentStatus === 'Paid' ? 'bg-green-500' :
                              order.paymentStatus === 'Pending' ? 'bg-yellow-500' :
                              order.paymentStatus === 'Approved' ? 'bg-blue-500' :
                              'bg-red-500'
                            }`}>
                              <Text className="text-sm font-black text-white">
                                {order.paymentStatus === 'Paid' ? '💰 SENT TO CASHIER' :
                                 order.paymentStatus === 'Pending' ? '⏳ PENDING' :
                                 order.paymentStatus === 'Approved' ? '✓ APPROVED' :
                                 order.paymentStatus}
                              </Text>
                            </View>
                          </View>
                        </TouchableOpacity>
                      </View>

                      {/* Action Button if Food is Ready */}
                      {order.status === 'Ready' && (
                        <TouchableOpacity 
                          onPress={() => (order.pickedUpAt ? serveFood(order) : pickUpFood(order))}
                          className="bg-[#B8520B] py-3.5 rounded-xl mt-4"
                        >
                          <Text className="text-white font-black text-center text-base">
                            {order.pickedUpAt ? 'Serve to Customer' : 'Pick Up Food'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ))}
              </>
            )}

            {/* End of day audit */}
            {audit && (
              <View className="bg-white border border-[#EAE3DE] rounded-2xl p-4 mt-2 mb-4">
                <Text className="text-sm font-black text-[#1F130D] mb-3">Today's Audit</Text>
                {[
                  ['Money collected', audit.collected],
                  ['Confirmed by cashier', audit.confirmed],
                  ['Waiting for cashier', audit.waiting],
                  ['Reported missing', audit.missing],
                  ['Served but not paid', audit.unpaid]
                ].map(([label, amount]) => (
                  <View key={label} className="flex-row justify-between mb-1.5">
                    <Text className="text-xs text-gray-600">{label}</Text>
                    <Text className="text-xs font-bold text-[#1F130D]">ETB {Number(amount).toFixed(2)}</Text>
                  </View>
                ))}
              </View>
            )}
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
                <Text className="text-xs text-gray-600 mt-1">{order.serviceType === 'delivery' ? `Delivery: ${order.deliveryAddress?.street || ''}` : `Table: ${order.table?.tableNumber || order.tableNumber || 'N/A'}`}</Text>
                <Text className="text-xs text-gray-600">{(order.orderItems || []).map(item => `${item.quantity}x ${item.name}`).join(', ')}</Text>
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

      {/* Floating Checkout Button (Menu Tab Only) */}
      {activeTab === 'menu' && cart.length > 0 && (
        <View className="absolute bottom-0 left-0 right-0 bg-white border-t border-gray-200 px-5 py-3 shadow-2xl">
          <TouchableOpacity 
            onPress={openOrderForm}
            disabled={loading}
            className="bg-[#B8520B] py-4 rounded-2xl flex-row items-center justify-center"
          >
            {loading ? (
              <ActivityIndicator color="white" />
            ) : (
              <>
                <Ionicons name="flash" size={20} color="white" />
                <Text className="text-white font-black text-base ml-2">
                  Place Order ({cartCount} items) - ETB {cartTotal.toFixed(2)}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* Order Form Modal */}
      <Modal
        visible={showOrderForm}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowOrderForm(false)}
      >
        <View className="flex-1 bg-black/50 justify-center items-center">
          <View className="bg-white rounded-3xl p-5 w-[90%] max-w-[400px] max-h-[88%] shadow-2xl">
            <View className="flex-row justify-between items-center mb-4">
              <Text className="text-lg font-black text-[#1F130D]">Order Details</Text>
              <TouchableOpacity onPress={() => setShowOrderForm(false)}>
                <Ionicons name="close-circle" size={24} color="#999" />
              </TouchableOpacity>
            </View>

            <ScrollView ref={orderFormScroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {/* Table Number */}
              <Text className="text-xs font-bold text-gray-600 mb-1.5 uppercase tracking-wide">Table Number *</Text>
              <TextInput
                value={tableNumber}
                onChangeText={setTableNumber}
                placeholder="Enter table number"
                placeholderTextColor="#9CA3AF"
                className="bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 text-sm mb-3 font-medium"
                keyboardType="number-pad"
              />

              {/* Customer Name */}
              <Text className="text-xs font-bold text-gray-600 mb-1.5 uppercase tracking-wide">Customer Name</Text>
              <TextInput
                value={customerName}
                onChangeText={setCustomerName}
                placeholder="Optional"
                placeholderTextColor="#9CA3AF"
                className="bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 text-sm mb-3 font-medium"
              />

              {/* Special Instructions */}
              <Text className="text-xs font-bold text-gray-600 mb-1.5 uppercase tracking-wide">Special Instructions</Text>
              <TextInput
                value={specialInstructions}
                onChangeText={setSpecialInstructions}
                placeholder="e.g., Extra spicy, No onions"
                placeholderTextColor="#9CA3AF"
                className="bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 text-sm mb-3 font-medium h-20"
                multiline
                numberOfLines={2}
                textAlignVertical="top"
              />

              {/* Order Summary */}
              <View className="bg-orange-50 border border-orange-200 rounded-xl p-3 mb-4">
                <Text className="text-sm font-bold text-gray-700 mb-2">Order Summary</Text>
                <OrderFoods
                  cart={cart}
                  menuItems={menuItems}
                  onAdd={addToCart}
                  onRemove={removeFromCart}
                  onOpenList={() => setTimeout(() => orderFormScroll.current?.scrollToEnd({ animated: true }), 100)}
                />
                <View className="border-t border-orange-300 mt-3 pt-2 flex-row justify-between">
                  <Text className="text-sm font-black text-gray-700">Total</Text>
                  <Text className="text-sm font-black text-[#B8520B]">ETB {cartTotal.toFixed(2)}</Text>
                </View>
              </View>

              {/* Submit Button */}
              <TouchableOpacity
                onPress={placeWaiterOrder}
                disabled={loading || cart.length === 0}
                className={`bg-[#B8520B] py-3 rounded-xl items-center mb-2 ${cart.length === 0 ? 'opacity-50' : ''}`}
              >
                {loading ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text className="text-white font-black text-sm">Confirm Order</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      </View>
    </View>
  );
}
