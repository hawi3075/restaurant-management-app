import React, { useState, useEffect, useCallback, useContext, useRef } from 'react';
import { View, TouchableOpacity, ScrollView, StatusBar, Image, ActivityIndicator, Alert } from 'react-native';
import { Modal } from '../../components/PhoneFrame';
import { Text, TextInput } from '../../i18n';
import LanguageButton from '../../components/LanguageButton';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import io from 'socket.io-client';
import { AuthContext } from '../../context/AuthContext';
import { BACKEND_URL } from '../../api/backend';
import { askFirst } from '../../utils/dialog';
import BottomBar from '../../components/BottomBar';

const API_URL = BACKEND_URL;
const SOCKET_URL = API_URL;

// Pending: approved by the waiter, the chef has not accepted it yet.
// Cooking: accepted by the chef. Ready: waiting to be served or delivered.
const kitchenStatus = (status) =>
  ({ Confirmed: 'Pending', Preparing: 'Cooking' }[status] || status);

export default function KitchenDashboardScreen({ route, navigation }) {
  const authContext = useContext(AuthContext);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [chefName, setChefName] = useState('Chef Alex');
  const [chefEmail, setChefEmail] = useState('kitchen@restaurant.com');
  const [chefPhone, setChefPhone] = useState('+251 911 223 344');
  const [chefImage, setChefImage] = useState(null);
  const [isLoadingOrders, setIsLoadingOrders] = useState(true);

  const [activeTab, setActiveTab] = useState('All');
  const [kitchenOrders, setKitchenOrders] = useState([]);
  const [pickupNotice, setPickupNotice] = useState('');
  const [offline, setOffline] = useState(false);

  // The pick-up message closes by itself
  useEffect(() => {
    if (!pickupNotice) return undefined;
    const timer = setTimeout(() => setPickupNotice(''), 8000);
    return () => clearTimeout(timer);
  }, [pickupNotice]);

  const formatOrderData = (ordersList) => {
    return (ordersList || []).map((order, index) => {
      let formattedAddress = null;
      if (order.serviceType === 'delivery' && order.deliveryAddress) {
        if (typeof order.deliveryAddress === 'object') {
          const { street, city } = order.deliveryAddress;
          formattedAddress = [street, city].filter(Boolean).join(', ') || 'GPS Location Coordinates';
        } else {
          formattedAddress = String(order.deliveryAddress);
        }
      }

      const orderItems = (order.orderItems || order.items || []).map((item) => {
        const unitPrice = Number(item.unitPrice || item.price || item.menuItem?.price) || 0;
        return {
          name: `${item.quantity || 1}x ${item.name || item.menuItem?.name || item.title || 'Item'}`,
          note: item.note ? `Note: ${item.note}` : (unitPrice > 0 ? `ETB ${unitPrice.toFixed(2)}` : 'Regular'),
          totalPrice: unitPrice * (Number(item.quantity) || 1)
        };
      });

      const calculatedTotal = orderItems.reduce((sum, item) => sum + item.totalPrice, 0);
      const finalTotal = Number(order.totalAmount || order.total || calculatedTotal || 0);

      return {
        id: order._id || order.id || `k${index + 1}`,
        table: order.table?.tableNumber ? `Table ${String(order.table.tableNumber).padStart(2, '0')}` : (order.tableNumber ? `Table ${order.tableNumber}` : 'Walk-in'),
        time: order.createdAt ? new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Now',
        status: kitchenStatus(order.status),
        source: order.paymentMethod === 'telebirr' ? 'Telebirr Order' : (order.serviceType || 'Customer App'),
        deliveryAddress: formattedAddress,
        phone: order.phone || order.customerPhone || null,
        serviceType: order.serviceType || 'dine-in',
        pickedUpBy: order.pickedUpAt ? order.pickedUpBy || 'the waiter' : '',
        totalAmount: `ETB ${finalTotal.toFixed(2)}`,
        items: orderItems,
        image: null
      };
    });
  };

  // Only the newest request may fill the list: a slower, older answer could remove a new order
  const lastRequest = useRef(0);
  const fetchKitchenOrders = useCallback(async (quiet) => {
    const request = ++lastRequest.current;
    try {
      if (quiet !== true) setIsLoadingOrders(true);
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${API_URL}/api/orders/incoming`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Failed to fetch kitchen orders');

      const rawOrders = data.success ? (data.orders || []) : (Array.isArray(data) ? data : (data.orders || []));
      const activeOrders = rawOrders.filter(o => {
        const st = (o.status || 'Pending').toLowerCase();
        return st !== 'served' && st !== 'delivered' && st !== 'cancelled';
      });

      if (request !== lastRequest.current) return;
      setKitchenOrders(formatOrderData(activeOrders));
      setOffline(false);
    } catch (error) {
      console.error('Fetch Kitchen Orders Error:', error);
      if (request === lastRequest.current) setOffline(true); // The tickets already on the screen stay
    } finally {
      setIsLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    loadChefProfile();
    fetchKitchenOrders();

    const socket = io(SOCKET_URL, {
      transports: ['websocket'],
      auth: (send) => AsyncStorage.getItem('token').then((token) => send({ token })),
    });

    // Catch up on anything missed while offline
    socket.on('connect', () => fetchKitchenOrders(true));
    // Also after every change, so an answer that was already on its way is replaced
    ['new_kitchen_order', 'food_picked_up', 'order_status_updated'].forEach((event) => socket.on(event, () => fetchKitchenOrders(true)));

    // Sent once a waiter approves the order
    socket.on('new_kitchen_order', (newOrder) => {
      const [formatted] = formatOrderData([newOrder]);
      setKitchenOrders(prev => [formatted, ...prev.filter(o => String(o.id) !== String(formatted.id))]);
    });

    // A waiter took the food from the kitchen
    socket.on('food_picked_up', (order) => {
      const [formatted] = formatOrderData([order]);
      setKitchenOrders(prev => prev.map(o => (String(o.id) === String(formatted.id) ? formatted : o)));
      setPickupNotice(`${formatted.table} picked up by ${formatted.pickedUpBy}`);
    });

    socket.on('order_status_updated', (data) => {
      if (data.status === 'Out for Delivery') setPickupNotice('Delivery order picked up by the driver');
      const finished = ['Served', 'Cancelled', 'Out for Delivery'].includes(data.status);
      const updatedStatus = kitchenStatus(data.status);

      setKitchenOrders(prev => finished
        ? prev.filter(o => String(o.id) !== String(data.id))
        : prev.map(o => (String(o.id) === String(data.id) ? { ...o, status: updatedStatus, pickedUpBy: '' } : o)));
    });

    return () => {
      socket.disconnect();
    };
  }, [fetchKitchenOrders]);

  const loadChefProfile = async () => {
    try {
      const storedUser = await AsyncStorage.getItem('user');
      if (storedUser) {
        const parsedUser = JSON.parse(storedUser);
        if (parsedUser.name) setChefName(parsedUser.name);
        if (parsedUser.email) setChefEmail(parsedUser.email);
        if (parsedUser.phone) setChefPhone(parsedUser.phone);
        if (parsedUser.image) setChefImage(parsedUser.image);
      }
    } catch (error) {
      console.error('Error loading stored chef profile:', error);
    }
  };

  const handleLogout = async () => {
    try {
      setProfileModalVisible(false);
      
      if (authContext && authContext.logout) {
        await authContext.logout();
      } else {
        await AsyncStorage.removeItem('token');
        await AsyncStorage.removeItem('user');
      }
      
      navigation.reset({
        index: 0,
        routes: [{ name: 'Login' }],
      });
    } catch (error) {
      console.error('Logout Error:', error);
      Alert.alert('Error', 'Failed to log out properly. Please try again.');
    }
  };

  const saveProfileChanges = async () => {
    try {
      const storedUser = await AsyncStorage.getItem('user');
      let parsedUser = storedUser ? JSON.parse(storedUser) : {};
      
      parsedUser.name = chefName;
      parsedUser.email = chefEmail;
      parsedUser.phone = chefPhone;
      if (chefImage) parsedUser.image = chefImage;

      await AsyncStorage.setItem('user', JSON.stringify(parsedUser));
      setProfileModalVisible(false);
      Alert.alert('Success', 'Profile updated successfully!');
    } catch (error) {
      console.error('Save Profile Error:', error);
      Alert.alert('Error', 'Failed to save profile changes.');
    }
  };

  const pickChefImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled) {
      setChefImage(result.assets[0].uri);
    }
  };

  const updateOrderStatus = async (id, newStatus) => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${API_URL}/api/orders/${id}/status`, {
        method: 'PUT',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json' 
        },
        body: JSON.stringify({ status: newStatus })
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Failed to update order');

      const localStatus = kitchenStatus(newStatus);
      setKitchenOrders((prev) => prev.map((order) => (order.id === id ? { ...order, status: localStatus } : order)));
      
      const successMsg = newStatus === 'Ready' 
        ? 'Order marked as Ready! It is now synced to the Driver or Waiter queue.' 
        : 'Order accepted. It is now in Cooking.';
      Alert.alert('Success', successMsg);
    } catch (error) {
      console.error('Update Kitchen Order Error:', error);
      Alert.alert('Error', error.message || 'Unable to update order status');
    }
  };

  const filteredOrders = kitchenOrders.filter(order => {
    if (activeTab === 'All') return true;
    return order.status.toLowerCase() === activeTab.toLowerCase();
  });

  const pendingCount = kitchenOrders.filter(o => o.status === 'Pending').length;
  const cookingCount = kitchenOrders.filter(o => o.status === 'Cooking').length;

  return (
    <View className="flex-1 bg-[#F8F9FC] items-center justify-center">
      <View className="w-full max-w-[440px] flex-1 bg-[#F8F9FC] relative shadow-2xl border-x border-[#EAE3DE] pb-16">
        <StatusBar barStyle="dark-content" backgroundColor="#F8F9FC" />

        {/* Top Header */}
        <View className="pt-12 px-5 pb-4 bg-white border-b border-[#EAE3DE] flex-row justify-between items-center">
          <TouchableOpacity onPress={() => setProfileModalVisible(true)} className="flex-row items-center flex-1 pr-2">
            <View className="w-9 h-9 bg-[#FEF7F3] rounded-full border border-[#B8520B]/30 items-center justify-center mr-2.5 overflow-hidden">
              {chefImage ? (
                <Image source={{ uri: chefImage }} className="w-full h-full" />
              ) : (
                <Ionicons name="restaurant" size={16} color="#B8520B" />
              )}
            </View>
            <View className="flex-1">
              <Text className="text-sm font-black text-[#1F130D]" numberOfLines={1}>{chefName}</Text>
              <Text className="text-[10px] text-gray-400" numberOfLines={1}>Tap profile to edit</Text>
            </View>
          </TouchableOpacity>
          
          <LanguageButton className="mr-2" />
          <TouchableOpacity onPress={fetchKitchenOrders} className="bg-[#FEF7F3] h-9 px-3 rounded-xl border border-[#B8520B]/20 flex-row items-center active:scale-95">
            <Ionicons name="refresh" size={14} color="#B8520B" style={{ marginRight: 5 }} />
            <Text className="text-[11px] font-bold text-[#B8520B]">Refresh</Text>
          </TouchableOpacity>
        </View>

        {offline ? (
          <TouchableOpacity onPress={fetchKitchenOrders} className="mx-5 mt-3 bg-red-50 border border-red-300 rounded-xl p-3 flex-row items-center">
            <Ionicons name="cloud-offline" size={18} color="#DC2626" />
            <Text className="text-xs font-bold text-red-700 ml-2 flex-1">No connection. Please try again.</Text>
          </TouchableOpacity>
        ) : null}

        {/* Food picked up message */}
        {pickupNotice ? (
          <TouchableOpacity
            onPress={() => setPickupNotice('')}
            className="mx-5 mt-3 bg-[#FEF7F3] border border-[#B8520B] rounded-xl p-3 flex-row items-center"
          >
            <Ionicons name="checkmark-done-circle" size={20} color="#B8520B" />
            <Text className="text-sm font-bold text-[#B8520B] ml-2 flex-1">{pickupNotice}</Text>
            <Ionicons name="close" size={16} color="#B8520B" />
          </TouchableOpacity>
        ) : null}

        {/* Main Content Scrollable */}
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false} contentContainerClassName="px-5 pt-4 pb-20">
          
          {/* Quick Metrics */}
          <View className="flex-row gap-3 mb-4">
            <View className="flex-1 bg-white rounded-3xl p-4 border border-[#EAE3DE] shadow-xs">
              <View className="flex-row justify-between items-center mb-2">
                <Text className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Pending Orders</Text>
                <Ionicons name="alert-circle-outline" size={16} color="#B8520B" />
              </View>
              <Text className="text-2xl font-black text-[#B8520B]">{pendingCount}</Text>
            </View>
            <View className="flex-1 bg-white rounded-3xl p-4 border border-[#EAE3DE] shadow-xs">
              <View className="flex-row justify-between items-center mb-2">
                <Text className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Cooking Now</Text>
                <Ionicons name="flame-outline" size={16} color="#E67E22" />
              </View>
              <Text className="text-2xl font-black text-[#1F130D]">{cookingCount}</Text>
            </View>
          </View>

          {/* Filter Tabs */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4 flex-row">
            {['All', 'Pending', 'Cooking', 'Ready'].map((tab) => (
              <TouchableOpacity 
                key={tab}
                onPress={() => setActiveTab(tab)}
                className={`px-4 py-2 rounded-xl mr-2 border ${activeTab === tab ? 'bg-[#B8520B] border-[#B8520B]' : 'bg-white border-[#EAE3DE]'}`}
              >
                <Text className={`text-xs font-bold ${activeTab === tab ? 'text-white' : 'text-[#1F130D]'}`}>{tab}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Orders Queue Header */}
          <Text className="text-xs font-bold text-gray-400 uppercase mb-3 ml-1 tracking-wider">
            Active Kitchen Tickets ({filteredOrders.length})
          </Text>

          {/* Orders List */}
          {isLoadingOrders ? (
            <View className="py-16 items-center justify-center">
              <ActivityIndicator size="large" color="#B8520B" />
            </View>
          ) : offline && kitchenOrders.length === 0 ? null : filteredOrders.length === 0 ? (
            <View className="py-16 items-center justify-center bg-white rounded-3xl border border-[#EAE3DE] p-6 shadow-xs">
              <Ionicons name="restaurant-outline" size={36} color="#9E9E9E" style={{ marginBottom: 8 }} />
              <Text className="text-sm font-bold text-gray-600">No active kitchen orders</Text>
              <Text className="text-xs text-gray-400 mt-1 text-center">New orders from customer checkouts will appear here instantly.</Text>
            </View>
          ) : filteredOrders.map((order) => (
            <View key={order.id} className={`bg-white rounded-3xl p-4 border mb-3 shadow-xs ${order.status === 'Pending' ? 'border-[#B8520B]' : 'border-[#EAE3DE]'}`}>
              <View className="flex-row justify-between items-center mb-2.5 pb-2.5 border-b border-[#F8F9FC]">
                <View className="flex-row items-center">
                  <Text className="text-xs font-black text-[#1F130D] bg-[#FEF7F3] px-2.5 py-1 rounded-lg border border-[#B8520B]/20 mr-2">
                    {order.table}
                  </Text>
                  <Text className="text-[10px] bg-gray-100 text-gray-500 px-2 py-0.5 rounded mr-2">{order.source}</Text>
                  <Text className="text-[11px] text-gray-400">{order.time}</Text>
                </View>
                <View className={`px-2.5 py-1 rounded-full ${order.status === 'Pending' ? 'bg-[#FEF7F3] border border-[#B8520B]/30' : order.status === 'Cooking' ? 'bg-amber-50 border border-amber-200' : 'bg-green-50 border border-green-200'}`}>
                  <Text className={`text-[10px] font-bold ${order.status === 'Pending' ? 'text-[#B8520B]' : order.status === 'Cooking' ? 'text-amber-600' : 'text-green-600'}`}>
                    {order.pickedUpBy ? 'Picked Up' : order.status}
                  </Text>
                </View>
              </View>

              {/* Checkout Delivery & Contact Meta Data */}
              {(order.deliveryAddress || order.phone) && (
                <View className="bg-[#F8F9FC] p-2.5 rounded-2xl mb-3 border border-[#EAE3DE]">
                  <Text className="text-[10px] font-bold text-[#1F130D] mb-0.5">Checkout Info for Driver Coordination:</Text>
                  {order.deliveryAddress && <Text className="text-[10px] text-gray-600">📍 {order.deliveryAddress}</Text>}
                  {order.phone && <Text className="text-[10px] text-gray-600 mt-0.5">📞 {order.phone}</Text>}
                </View>
              )}

              {/* Order Items */}
              <View className="mb-3">
                {order.items.map((item, idx) => (
                  <View key={idx} className="flex-row justify-between py-1 border-b border-gray-50">
                    <Text className="text-xs font-bold text-[#1F130D]">{item.name}</Text>
                    <Text className="text-[10px] text-[#B8520B] font-semibold">{item.note}</Text>
                  </View>
                ))}
              </View>

              {/* Order Total & Action Buttons */}
              <View className="flex-row justify-between items-center pt-2.5 border-t border-[#F8F9FC]">
                <View>
                  <Text className="text-[9px] font-bold text-gray-400 uppercase">Total Amount</Text>
                  <Text className="text-xs font-black text-[#B8520B]">{order.totalAmount}</Text>
                </View>

                <View className="flex-row gap-2">
                  {order.status === 'Pending' && (
                    <TouchableOpacity 
                      onPress={() => askFirst(`Do you want to accept ${order.table} and start cooking?`, () => updateOrderStatus(order.id, 'Preparing'))}
                      className="bg-[#B8520B] px-4 py-2 rounded-xl flex-row items-center active:scale-95 shadow-md shadow-[#B8520B]/30"
                    >
                      <Ionicons name="flame" size={14} color="white" style={{ marginRight: 4 }} />
                      <Text className="text-xs font-bold text-white text-center" style={{ minWidth: 92 }}>Accept & Cook</Text>
                    </TouchableOpacity>
                  )}
                  {order.status === 'Cooking' && (
                    <TouchableOpacity 
                      onPress={() => askFirst(`Is the food for ${order.table} ready?`, () => updateOrderStatus(order.id, 'Ready'))}
                      className="bg-emerald-600 px-4 py-2 rounded-xl flex-row items-center active:scale-95 shadow-md shadow-emerald-600/30"
                    >
                      <Ionicons name="checkmark-circle" size={14} color="white" style={{ marginRight: 4 }} />
                      <Text className="text-xs font-bold text-white">Mark as Ready</Text>
                    </TouchableOpacity>
                  )}
                  {order.status === 'Ready' && (order.pickedUpBy ? (
                    <View className="bg-[#FEF7F3] px-3 py-1.5 rounded-xl border border-[#B8520B]/30 flex-row items-center">
                      <Ionicons name="checkmark-done" size={13} color="#B8520B" style={{ marginRight: 4 }} />
                      <Text className="text-[10px] font-bold text-[#B8520B]">Picked up by {order.pickedUpBy}</Text>
                    </View>
                  ) : (
                    <View className="bg-green-50 px-3 py-1.5 rounded-xl border border-green-200">
                      <Text className="text-[10px] font-bold text-green-700">
                        {order.serviceType === 'delivery' ? 'Ready for Driver Pickup' : 'Ready for Waiter Pickup'}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          ))}

        </ScrollView>

        {/* --- PROFILE MODAL --- */}
        <Modal visible={profileModalVisible} animationType="slide" transparent={true}>
          <View className="flex-1 bg-black/50 justify-end items-center">
            <View className="bg-white w-full max-w-[440px] rounded-t-3xl p-6 max-h-full shadow-2xl border-t border-gray-100">
              <View className="flex-row justify-between items-center mb-4">
                <Text className="text-base font-black text-[#1F130D]">Head Chef Profile</Text>
                <TouchableOpacity onPress={() => setProfileModalVisible(false)}>
                  <Ionicons name="close" size={20} color="#1F130D" />
                </TouchableOpacity>
              </View>

              <View className="items-center mb-4 relative">
                <TouchableOpacity onPress={pickChefImage} className="relative">
                  <View className="w-20 h-20 bg-[#FEF7F3] rounded-full border border-[#B8520B]/30 items-center justify-center overflow-hidden shadow-xs">
                    {chefImage ? (
                      <Image source={{ uri: chefImage }} className="w-full h-full" />
                    ) : (
                      <Ionicons name="restaurant" size={32} color="#B8520B" />
                    )}
                  </View>
                  <View className="absolute bottom-0 right-0 bg-[#B8520B] p-1.5 rounded-full border-2 border-white shadow-sm">
                    <Ionicons name="camera" size={12} color="white" />
                  </View>
                </TouchableOpacity>
                <Text className="text-xs font-bold text-[#B8520B] mt-2">Tap icon to change photo</Text>
              </View>

              <Text className="text-[11px] font-bold text-gray-500 mb-1">Chef Name</Text>
              <TextInput className="bg-[#F8F9FC] border border-[#EAE3DE] p-3 rounded-xl text-xs mb-3 text-[#1F130D]" value={chefName} onChangeText={setChefName} />
              
              <Text className="text-[11px] font-bold text-gray-500 mb-1">Email Address</Text>
              <TextInput className="bg-[#F8F9FC] border border-[#EAE3DE] p-3 rounded-xl text-xs mb-3 text-[#1F130D]" value={chefEmail} onChangeText={setChefEmail} />
              
              <Text className="text-[11px] font-bold text-gray-500 mb-1">Phone Number</Text>
              <TextInput className="bg-[#F8F9FC] border border-[#EAE3DE] p-3 rounded-xl text-xs mb-5 text-[#1F130D]" value={chefPhone} onChangeText={setChefPhone} />
              
              <TouchableOpacity onPress={saveProfileChanges} className="bg-[#B8520B] py-3.5 rounded-xl items-center mb-3 active:scale-95 shadow-md shadow-[#B8520B]/30">
                <Text className="text-white text-xs font-bold">Save Changes</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => askFirst('Do you want to log out?', handleLogout, { danger: true })} className="bg-red-50 border border-red-200 py-3 rounded-xl items-center flex-row justify-center active:scale-95">
                <Ionicons name="log-out-outline" size={14} color="#DC2626" style={{ marginRight: 6 }} />
                <Text className="text-red-600 font-bold text-xs">Log Out</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Bottom Navigation Bar */}
        <BottomBar items={[
          { label: 'Kitchen Queue', icon: 'fast-food', active: !profileModalVisible, onPress: () => setActiveTab('All') },
          { label: 'Chef Profile', icon: 'person', active: profileModalVisible, onPress: () => setProfileModalVisible(true) },
        ]} />

      </View>
    </View>
  );
}