import React, { useState, useEffect } from 'react';
import { View, TouchableOpacity, ScrollView, StatusBar, Image, ActivityIndicator, Alert } from 'react-native';
import { Modal } from '../../components/PhoneFrame';
import { Text, TextInput } from '../../i18n';
import { Ionicons } from '@expo/vector-icons';
import StarRating from '../../components/StarRating';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { io } from 'socket.io-client';
import { BACKEND_URL, resolveImage } from '../../api/backend';
import SafeBottomBar from '../../components/SafeBottomBar';

// What the customer reads for each step of their order
const STATUS_LABELS = {
  Pending: 'Waiting for waiter approval',
  AwaitingPaymentApproval: 'Waiting for waiter approval',
  Confirmed: 'Ordered successfully',
  Preparing: 'Being prepared',
};

// Once the waiter approves an order it moves from Active Orders to Order History
const isWaitingForWaiter = (order) => ['Pending', 'AwaitingPaymentApproval'].includes(order.status || 'Pending');

export default function OrderHistoryScreen({ route, navigation }) {
  const [activeTab, setActiveTab] = useState('active'); // 'active' or 'history'
  const [isLoading, setIsLoading] = useState(true);
  const [activeOrders, setActiveOrders] = useState([]);
  const [pastOrders, setPastOrders] = useState([]);

  // Review Modal State
  const [isReviewModalVisible, setIsReviewModalVisible] = useState(false);
  const [selectedOrderForReview, setSelectedOrderForReview] = useState(null);
  const [rating, setRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  
  const isLoggedIn = route?.params?.isLoggedIn ?? true;

  useEffect(() => {
    fetchUserOrders();

    const socket = io(BACKEND_URL, {
      auth: (send) => AsyncStorage.getItem('token').then((token) => send({ token })),
    });
    socket.on('order_status_updated', fetchUserOrders);
    socket.on('order_payment_updated', fetchUserOrders);

    return () => {
      socket.disconnect();
    };
  }, []);

  const fetchUserOrders = async () => {
    try {
      setIsLoading(true);
      const token = await AsyncStorage.getItem('token');
      const storedUser = await AsyncStorage.getItem('user');
      let userEmail = null;
      
      if (storedUser) {
        try {
          const parsedUser = JSON.parse(storedUser);
          userEmail = parsedUser?.email;
        } catch (e) {
          console.error('Failed to parse stored user', e);
        }
      }

      const response = await fetch(`${BACKEND_URL}/api/orders/user`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
          ...(userEmail ? { 'x-user-email': userEmail } : {})
        }
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Failed to fetch orders.');

      // Safely grab array from response structure ({ success: true, orders: [...] } or direct array)
      const allOrders = data.orders || data.data || (Array.isArray(data) ? data : []);
      
      const active = allOrders.filter(o => {
        return isWaitingForWaiter(o);
      });
      
      const past = allOrders.filter(o => {
        return !isWaitingForWaiter(o);
      });

      setActiveOrders(active);
      setPastOrders(past);

    } catch (error) {
      console.error('Fetch Orders Error:', error);
      setActiveOrders([]);
      setPastOrders([]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenReviewModal = (order) => {
    setSelectedOrderForReview(order);
    setRating(0);
    setReviewComment('');
    setIsReviewModalVisible(true);
  };

  const handleSubmitReview = async () => {
    if (!selectedOrderForReview) return;
    if (!rating) {
      Alert.alert('Choose your stars', 'Please tap a star to rate your order.');
      return;
    }
    try {
      setIsSubmittingReview(true);
      const token = await AsyncStorage.getItem('token');
      
      const firstItem = selectedOrderForReview.orderItems?.[0] || {};
      const menuItemId = firstItem.menuItem?._id || firstItem.menuItem || firstItem._id;

      const response = await fetch(`${BACKEND_URL}/api/reviews`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          orderId: selectedOrderForReview._id || selectedOrderForReview.id,
          menuItemId: menuItemId,
          rating: rating,
          comment: reviewComment
        })
      });

      if (response.ok) {
        Alert.alert('Thank you!', 'Your review has been submitted successfully.');
        setIsReviewModalVisible(false);
      } else {
        const errData = await response.json();
        Alert.alert('Error', errData.message || 'Failed to submit review.');
      }
    } catch (err) {
      console.error('Submit review error:', err);
      Alert.alert('Error', 'Network error submitting review.');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const displayedOrders = activeTab === 'active' ? activeOrders : pastOrders;

  return (
    <View className="flex-1 bg-[#F8F9FC] items-center">
      <View className="w-full max-w-[440px] flex-1 bg-[#F8F9FC] relative shadow-2xl">
        <StatusBar barStyle="dark-content" backgroundColor="#F8F9FC" />

        {/* Top Header */}
        <View className="pt-12 px-5 pb-4 bg-white border-b border-[#EAE3DE] flex-row justify-between items-center shadow-xs">
          <Text className="text-xl font-black text-[#1F130D]">My Orders</Text>
          <TouchableOpacity onPress={() => navigation.navigate('CartScreen')} className="w-9 h-9 bg-[#FEF7F3] rounded-full items-center justify-center border border-[#B8520B]/20">
            <Ionicons name="cart-outline" size={18} color="#B8520B" />
          </TouchableOpacity>
        </View>

        {/* Tabs Switcher */}
        <View className="px-5 mt-4 mb-2">
          <View className="flex-row bg-[#EAE3DE]/50 p-1 rounded-2xl">
            <TouchableOpacity 
              onPress={() => setActiveTab('active')} 
              className={`flex-1 py-2.5 rounded-xl items-center ${activeTab === 'active' ? 'bg-white shadow-xs' : ''}`}
            >
              <Text className={`text-xs font-bold ${activeTab === 'active' ? 'text-[#B8520B]' : 'text-gray-500'}`}>
                Active Orders ({activeOrders.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity 
              onPress={() => setActiveTab('history')} 
              className={`flex-1 py-2.5 rounded-xl items-center ${activeTab === 'history' ? 'bg-white shadow-xs' : ''}`}
            >
              <Text className={`text-xs font-bold ${activeTab === 'history' ? 'text-[#B8520B]' : 'text-gray-500'}`}>
                Order History ({pastOrders.length})
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Orders List */}
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false} contentContainerClassName="px-5 pt-2 pb-24">
          {isLoading ? (
            <View className="py-20 items-center justify-center">
              <ActivityIndicator size="large" color="#B8520B" />
            </View>
          ) : displayedOrders.length === 0 ? (
            <View className="items-center justify-center pt-20">
              <View className="w-16 h-16 bg-[#FEF7F3] rounded-full items-center justify-center mb-3 border border-[#B8520B]/20">
                <Ionicons name="receipt-outline" size={28} color="#B8520B" />
              </View>
              <Text className="text-sm font-bold text-[#1F130D] mb-1">No orders found</Text>
              <Text className="text-[11px] text-gray-400 text-center px-6">
                You don't have any {activeTab === 'active' ? 'active' : 'past'} orders right now.
              </Text>
            </View>
          ) : (
            displayedOrders.map((order, index) => {
              const uniqueKey = order._id || order.id || index.toString();
              
              let itemNames = 'Order Item';
              let firstItemImage = 'https://images.unsplash.com/photo-1541544741938-0af808871cc0?auto=format&fit=crop&w=400&q=80';
              
              // Robust check for images across different database naming conventions
              if (order.orderItems?.length > 0) {
                itemNames = order.orderItems.map(i => `${i.quantity || 1}x ${i.name || i.menuItem?.name || 'Dish'}`).join(', ');
              }
              if (order.image || order.imageUrl || order.img || order.photo) {
                firstItemImage = order.image || order.imageUrl || order.img || order.photo;
              } else if (order.orderItems && order.orderItems.length > 0) {
                const firstItem = order.orderItems[0];
                firstItemImage = 
                  firstItem.image || 
                  firstItem.imageUrl || 
                  firstItem.img || 
                  firstItem.photo || 
                  firstItem.menuItem?.image || 
                  firstItem.menuItem?.imageUrl || 
                  firstItem.menuItem?.img || 
                  firstItem.menuItem?.photo || 
                  firstItemImage;
              } else if (order.items) {
                itemNames = order.items;
              }

              const orderIdDisplay = `#${order._id ? String(order._id).slice(-6).toUpperCase() : (order.id || '000000')}`;
              
              let orderDate = 'Recent Order';
              const rawDate = order.createdAt || order.date;
              if (rawDate) {
                const parsed = new Date(rawDate);
                if (!isNaN(parsed.getTime())) {
                  orderDate = parsed.toLocaleDateString() + ' ' + parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                } else if (typeof order.date === 'string') {
                  orderDate = order.date;
                }
              }

              const totalVal = Number(order.totalAmount ?? (typeof order.total === 'string' ? order.total.replace('$', '').replace('ETB', '').trim() : order.total) ?? 0);
              const orderStatus = order.status || 'Pending';
              const isWaiting = ['Preparing', 'Pending', 'AwaitingPaymentApproval'].includes(orderStatus);

              return (
                <View key={uniqueKey} className="bg-white rounded-2xl border border-[#EAE3DE] p-4 mb-3 shadow-xs">
                  <View className="flex-row justify-between items-center mb-3 border-b border-[#F8F9FC] pb-2.5">
                    <View>
                      <Text className="text-xs font-black text-[#1F130D]">{orderIdDisplay}</Text>
                      <Text className="text-[9px] text-gray-400">{orderDate}</Text>
                    </View>
                    <View className={`px-2.5 py-1 rounded-full ${isWaiting ? 'bg-[#FEF7F3] border border-[#B8520B]/30' : 'bg-green-50 border border-green-200'}`}>
                      <Text className={`text-[9px] font-bold ${isWaiting ? 'text-[#B8520B]' : 'text-green-600'}`}>
                        {STATUS_LABELS[orderStatus] || orderStatus}
                      </Text>
                    </View>
                  </View>

                  <View className="flex-row items-center mb-3">
                    <Image 
                      source={{ uri: resolveImage(firstItemImage) }} 
                      className="w-14 h-14 rounded-xl mr-3 bg-gray-100 border border-[#EAE3DE]" 
                    />
                    <View className="flex-1">
                      <Text className="text-[11px] font-bold text-[#1F130D] mb-1" numberOfLines={2}>{itemNames}</Text>
                      <Text className="text-xs font-black text-[#B8520B]">ETB {totalVal.toFixed(2)}</Text>
                    </View>
                  </View>

                  <View className="flex-row justify-between items-center pt-2 border-t border-[#F8F9FC]">
                    <Text className="text-[10px] text-gray-400 uppercase font-semibold">Payment: {order.paymentMethod || 'Cash'}</Text>
                    
                    <View className="flex-row space-x-2">
                      {['Served', 'Delivered'].includes(orderStatus) && (
                        <TouchableOpacity 
                          onPress={() => handleOpenReviewModal(order)}
                          className="bg-[#FEF7F3] border border-[#B8520B]/40 px-3 py-1.5 rounded-xl flex-row items-center mr-2"
                        >
                          <Ionicons name="star-outline" size={11} color="#B8520B" style={{ marginRight: 3 }} />
                          <Text className="text-[10px] font-bold text-[#B8520B]">Write Review</Text>
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity 
                        onPress={() => navigation.navigate('MenuScreen')}
                        className="bg-[#B8520B] px-3.5 py-1.5 rounded-xl"
                      >
                        <Text className="text-[10px] font-bold text-white">Reorder</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>

        {/* Review & Rating Modal */}
        <Modal
          visible={isReviewModalVisible}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setIsReviewModalVisible(false)}
        >
          <View className="flex-1 bg-black/60 justify-center items-center px-5">
            <View className="bg-white w-full max-w-[360px] rounded-3xl p-5 shadow-2xl border border-[#EAE3DE]">
              <View className="flex-row justify-between items-center mb-3">
                <Text className="text-base font-black text-[#1F130D]">Rate Your Order</Text>
                <TouchableOpacity onPress={() => setIsReviewModalVisible(false)}>
                  <Ionicons name="close" size={20} color="#757575" />
                </TouchableOpacity>
              </View>

              <Text className="text-xs text-gray-500 mb-4">How was your meal? Tap stars to rate.</Text>

              <StarRating value={rating} onChange={setRating} size={28} color="#E67E22" centered />

              <TextInput
                placeholder="Write your review or feedback here..."
                placeholderTextColor="#888888"
                multiline={true}
                numberOfLines={4}
                value={reviewComment}
                onChangeText={setReviewComment}
                className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-2xl p-3 text-xs text-[#1F130D] h-24 mb-4 text-top"
              />

              <TouchableOpacity 
                onPress={handleSubmitReview}
                disabled={isSubmittingReview}
                className="bg-[#B8520B] py-3.5 rounded-2xl items-center shadow-md"
              >
                {isSubmittingReview ? (
                  <ActivityIndicator size="small" color="white" />
                ) : (
                  <Text className="text-white font-black text-xs uppercase tracking-wide">Submit Review</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Bottom Mobile Navigation Bar */}
        <SafeBottomBar className="absolute bottom-0 left-0 right-0 bg-white border-t border-[#EAE3DE] px-6 pt-2.5 flex-row justify-between items-center shadow-lg">
          <TouchableOpacity onPress={() => navigation.navigate('CustomerLanding', { isLoggedIn })} className="items-center">
            <Ionicons name="home-outline" size={18} color="#757575" />
            <Text className="text-[9px] font-semibold text-gray-500 mt-0.5">Home</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.navigate('OrderHistoryScreen')} className="items-center">
            <Ionicons name="receipt" size={18} color="#B8520B" />
            <Text className="text-[9px] font-bold text-[#B8520B] mt-0.5">Orders</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.navigate('MenuScreen')} className="items-center">
            <Ionicons name="restaurant-outline" size={18} color="#757575" />
            <Text className="text-[9px] font-semibold text-gray-500 mt-0.5">Menu</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.navigate('CartScreen')} className="items-center">
            <Ionicons name="cart-outline" size={18} color="#757575" />
            <Text className="text-[9px] font-semibold text-gray-500 mt-0.5">Cart</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            onPress={() => navigation.navigate(isLoggedIn ? 'CustomerProfileScreen' : 'Login', { isLoggedIn })} 
            className="items-center"
          >
            <Ionicons name={isLoggedIn ? "person-outline" : "log-in-outline"} size={18} color="#757575" />
            <Text className="text-[9px] font-semibold text-gray-500 mt-0.5">{isLoggedIn ? 'Profile' : 'Sign In'}</Text>
          </TouchableOpacity>
        </SafeBottomBar>

      </View>
    </View>
  );
}