import React, { useCallback, useEffect, useState, useRef } from 'react';
import { View, TouchableOpacity, ScrollView, StatusBar, Alert, Linking, Modal, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from '../../i18n';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import io from 'socket.io-client';
import LocationPicker from '../../components/LocationPicker';
import OrderFoods from '../../components/OrderFoods';
import { BACKEND_URL } from '../../api/backend';
import { askFirst } from '../../utils/dialog';
import { CITY, mapUrl } from '../../utils/maps';
import { getScannedTable } from '../../utils/table';

export default function CheckoutScreen({ route, navigation }) {
  const isLoggedIn = route?.params?.isLoggedIn ?? true;
  const scrollViewRef = useRef(null);
  const insets = useSafeAreaInsets();

  const [serviceType, setServiceType] = useState('dine-in'); // Default to dine-in first

  // Customer Form State
  const [fullName, setFullName] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [city, setCity] = useState(CITY.name);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [tableNumber, setTableNumber] = useState(route?.params?.selectedTableId || '');
  const [paymentMethod, setPaymentMethod] = useState('cash');

  // Fill in the table from its QR code. The customer can still change it
  useEffect(() => {
    getScannedTable().then((table) => table && setTableNumber((now) => now || table));
  }, []);

  const [isActivatingTelebirr, setIsActivatingTelebirr] = useState(false);
  const [paymentReference, setPaymentReference] = useState(`CHAPA-${Date.now()}`);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [isOrderComplete, setIsOrderComplete] = useState(false);
  const [cartItems, setCartItems] = useState([]);
  const [menuItems, setMenuItems] = useState([]); // For "Add More Food"

  useEffect(() => {
    fetch(`${BACKEND_URL}/api/menu`)
      .then(response => response.json())
      .then(data => setMenuItems(Array.isArray(data) ? data : data.menuItems || []))
      .catch(error => console.error('Menu fetch error:', error));
  }, []);

  // Inline Validation Error State
  const [errors, setErrors] = useState({});

  // The place chosen on the map: { name, latitude, longitude }
  const [place, setPlace] = useState(null);
  const [isMapModalVisible, setIsMapModalVisible] = useState(false);

  // Only people approved by the admin can order delivery. null = still checking
  const [deliveryApproved, setDeliveryApproved] = useState(null);
  const deliveryBlocked = serviceType === 'delivery' && !deliveryApproved;

  const checkDeliveryAccess = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/auth/profile`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      setDeliveryApproved(Boolean(data.user?.deliveryApproved));
    } catch (error) {
      console.error('Delivery access error:', error);
      setDeliveryApproved((now) => now ?? false);
    }
  }, []);

  useEffect(() => {
    checkDeliveryAccess();
    // The page opens up by itself when the admin approves
    const socket = io(BACKEND_URL, {
      auth: (send) => AsyncStorage.getItem('token').then((token) => send({ token })),
    });
    socket.on('delivery_access_updated', ({ approved }) => setDeliveryApproved(approved));
    return () => socket.disconnect();
  }, [checkDeliveryAccess]);

  const confirmPlace = (chosen) => {
    // Keep what the customer typed, for example "blue gate, 2nd floor"
    if (!streetAddress.trim() || streetAddress === place?.name) setStreetAddress(chosen.name);
    setPlace(chosen);
    setErrors({});
    setIsMapModalVisible(false);
  };

  useEffect(() => {
    const loadUserDataAndCart = async () => {
      try {
        const storedUser = await AsyncStorage.getItem('user');
        if (storedUser) {
          const parsedUser = JSON.parse(storedUser);
          if (parsedUser?.email) setEmail(parsedUser.email);
          if (parsedUser?.name) setFullName(parsedUser.name);
          if (parsedUser?.phone) setPhone(parsedUser.phone);
        }

        let items = route?.params?.cartItems || (route?.params?.item ? [route.params.item] : []);
        if (!items || items.length === 0) {
          const storedCart = await AsyncStorage.getItem('cart');
          items = storedCart ? JSON.parse(storedCart) : [];
        }
        
        const formattedItems = items.map(i => ({
          ...i,
          id: String(i.id || i._id),
          quantity: Number(i.quantity) || 1,
          price: Number(i.price) || 0
        }));

        setCartItems(formattedItems);
      } catch (error) {
        console.error('Load checkout data error', error);
      }
    };

    loadUserDataAndCart();
  }, []);

  const totalAmount = cartItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);

  // Changes one food here and in the saved cart. Other saved foods stay as they are.
  const setQuantity = async (food, quantity) => {
    const change = (items) => {
      if (quantity < 1) return items.filter(i => String(i.id) !== food.id);
      return items.some(i => String(i.id) === food.id)
        ? items.map(i => (String(i.id) === food.id ? { ...i, quantity } : i))
        : [...items, { ...food, quantity }];
    };
    setCartItems(change);
    try {
      const saved = JSON.parse(await AsyncStorage.getItem('cart') || '[]');
      await AsyncStorage.setItem('cart', JSON.stringify(change(saved)));
    } catch (e) {
      console.error('Failed to persist cart', e);
    }
  };

  const lineOf = (id) => cartItems.find(i => i.id === String(id));

  const addFood = (dish) => {
    const line = lineOf(dish._id);
    setQuantity(
      line || { id: String(dish._id), name: dish.name, price: Number(dish.price), image: dish.image, options: 'Regular' },
      (line?.quantity || 0) + 1
    );
  };

  const removeFood = (id) => setQuantity({ id: String(id) }, (lineOf(id)?.quantity || 0) - 1);

  useEffect(() => {
    const handleDeepLink = (event) => {
      if (event.url.includes('status=success')) {
        setIsOrderComplete(true);
      }
    };

    const subscription = Linking.addEventListener('url', handleDeepLink);

    Linking.getInitialURL().then((url) => {
      if (url && url.includes('status=success')) {
        setIsOrderComplete(true);
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  const paymentLabels = {
    telebirr: 'Telebirr',
    chapa: 'Chapa',
    card: 'Credit / Debit Card',
    cash: 'Cash on Delivery'
  };

  const activateTelebirr = async () => {
    setIsActivatingTelebirr(true);
    try {
      await new Promise(resolve => setTimeout(resolve, 1500));

      Alert.alert(
        'Telebirr Prompt Sent 📱',
        `A payment request for Birr ${Number(totalAmount).toFixed(2)} has been sent to your phone (${phone}). Please enter your Telebirr PIN on your device to authorize.`,
        [
          { 
            text: 'Simulate Success ✅', 
            onPress: () => {
              Alert.alert('Payment Verified!', 'Telebirr payment successful. You can now tap "Place Order Now".');
            }
          }
        ]
      );
    } catch (error) {
      Alert.alert('Telebirr Failed', 'Unable to reach Telebirr service.');
    } finally {
      setIsActivatingTelebirr(false);
    }
  };

  const handleValidationFailed = (fieldKey, message) => {
    setErrors({ [fieldKey]: message });
    scrollViewRef.current?.scrollTo({ y: 0, animated: true });
  };

  const handlePlaceOrder = () => {
    // Prevent duplicate order submissions
    if (isSubmittingOrder) {
      return;
    }

    setErrors({}); // Clear previous errors

    if (!fullName || fullName.trim() === '') {
      handleValidationFailed('fullName', 'Please enter your name');
      return;
    }

    if (!phone || phone.trim() === '') {
      handleValidationFailed('phone', 'Please enter your phone number');
      return;
    }

    let cleanPhone = phone.replace(/[^\d]/g, '');
    if (cleanPhone.startsWith('251')) {
      cleanPhone = '0' + cleanPhone.slice(3);
    }

    const phoneRegex = /^(09|07)\d{8}$/;
    if (!phoneRegex.test(cleanPhone)) {
      handleValidationFailed('phone', 'Please enter a valid phone number');
      return;
    }

    if (!email || email.trim() === '') {
      handleValidationFailed('email', 'Please enter your email');
      return;
    }

    if (serviceType === 'delivery') {
      if (!streetAddress || streetAddress.trim() === '') {
        handleValidationFailed('streetAddress', 'Please enter the street address');
        return;
      }
      if (!city || city.trim() === '') {
        handleValidationFailed('city', 'Please enter the city');
        return;
      }
      if (!place) {
        handleValidationFailed('place', 'Please choose your place on the map');
        return;
      }
    }

    if (serviceType === 'dine-in' && (!tableNumber || tableNumber.trim() === '')) {
      handleValidationFailed('tableNumber', 'Please enter the table number');
      return;
    }
    
    askFirst(`Do you want to place this order for Birr ${Number(totalAmount).toFixed(2)}?`, async () => {
      try {
        setIsSubmittingOrder(true); // Prevent duplicate submissions
        const token = await AsyncStorage.getItem('token');
        const orderItems = cartItems.map(i => ({ name: i.name, quantity: i.quantity, unitPrice: i.price, menuItem: i.id }));
        const txRef = paymentReference || `CHAPA-${Date.now()}`;
        setPaymentReference(txRef);

        const locationDetails = place ? `Delivery Address: ${streetAddress}, ${city} | Google Maps Link: ${mapUrl(place)}` : '';

        const payload = {
          customerName: fullName.trim(),
          phone: cleanPhone,
          serviceType,
          table: serviceType === 'dine-in' ? tableNumber : null,
          deliveryAddress: serviceType === 'delivery' ? {
            street: streetAddress.trim(),
            city: city.trim(),
            latitude: place.latitude,
            longitude: place.longitude,
          } : undefined,
          orderItems,
          totalAmount,
          specialInstructions: serviceType === 'delivery' ? locationDetails : `Dine-in Table: ${tableNumber}`,
          paymentMethod,
          paymentReference: ['telebirr', 'chapa'].includes(paymentMethod) ? txRef : ''
        };

        const res = await fetch(`${BACKEND_URL}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: token ? `Bearer ${token}` : '' },
          body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (data.code === 'PRICE_CHANGED') {
          // Show the current prices, so the customer confirms the real total
          const prices = Object.fromEntries(data.items.map(i => [String(i.menuItem), i.unitPrice]));
          setCartItems(current => current.map(i => ({ ...i, price: prices[String(i.id)] ?? i.price })));
        }
        if (data.code === 'DELIVERY_NOT_APPROVED') setDeliveryApproved(false);
        if (!res.ok) throw new Error(data.message || 'Failed to place order');

        // Take the ordered dishes out of the saved cart
        const orderedIds = cartItems.map(i => String(i.id));
        const savedCart = JSON.parse(await AsyncStorage.getItem('cart') || '[]');
        await AsyncStorage.setItem('cart', JSON.stringify(savedCart.filter(i => !orderedIds.includes(String(i.id)))));

        if (paymentMethod === 'chapa') {
          const paymentResponse = await fetch(`${BACKEND_URL}/api/payments/chapa/initiate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
              email,
              first_name: fullName.split(' ')[0] || fullName,
              last_name: fullName.split(' ').slice(1).join(' ') || fullName,
              phone_number: cleanPhone,
              orderId: data.order?._id || data._id,
            }),
          });

          const paymentData = await paymentResponse.json();
          if (!paymentResponse.ok) {
            throw new Error(paymentData.message || 'Unable to initialize Chapa payment.');
          }

          const checkoutUrl = paymentData.checkout_url || paymentData.data?.checkout_url;
          if (!checkoutUrl) {
            throw new Error('Chapa did not return a checkout URL.');
          }

          Alert.alert('Redirecting to Chapa', 'Complete the payment in Chapa to confirm your order.');
          await Linking.openURL(checkoutUrl);
          
          setTimeout(() => {
            setIsOrderComplete(true);
          }, 4000);

          return;
        }

        setIsOrderComplete(true);
      } catch (err) {
        console.error('Place Order Error:', err);
        handleValidationFailed('order', err.message || 'Unable to place order');
      } finally {
        setIsSubmittingOrder(false); // Re-enable order button
      }
    });
  };

  if (isOrderComplete) {
    return (
      <View className="flex-1 bg-[#F8F9FC] items-center justify-center p-5">
        <StatusBar barStyle="dark-content" backgroundColor="#F8F9FC" />
        <View className="bg-white w-full max-w-[380px] p-6 rounded-3xl items-center shadow-xl border border-[#EAE3DE]">
          <View className="w-16 h-16 bg-orange-50 rounded-2xl items-center justify-center mb-4 border border-[#B8520B]">
            <Ionicons name="time-outline" size={32} color="#B8520B" />
          </View>
          <Text className="text-lg font-black text-[#1F130D] mb-1 text-center">Order Submitted!</Text>
          <Text className="text-sm text-gray-600 text-center mb-2">
            Your order has been placed and is now waiting for waiter approval.
          </Text>
          <View className="bg-[#FEF7F3] border border-[#B8520B]/30 p-3 rounded-xl mb-6 w-full">
            <View className="flex-row items-center mb-2">
              <Ionicons name="hourglass-outline" size={16} color="#B8520B" />
              <Text className="text-xs font-bold text-[#B8520B] ml-2">Waiting for Waiter Approval</Text>
            </View>
            <Text className="text-[11px] text-gray-600">
              A waiter will check your order. Once approved, it goes to the kitchen and your order status changes to "Ordered successfully".
            </Text>
          </View>
          
          <TouchableOpacity
            onPress={() => navigation.navigate('OrderHistoryScreen', { isLoggedIn })}
            className="w-full bg-[#B8520B] py-3.5 rounded-xl items-center shadow-md active:opacity-95 mb-3"
          >
            <Text className="text-white font-bold text-xs uppercase tracking-wider">View Order Status</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => navigation.navigate('CustomerLanding', { isLoggedIn })}
            className="w-full bg-gray-100 py-3.5 rounded-xl items-center active:opacity-95"
          >
            <Text className="text-gray-700 font-bold text-xs uppercase tracking-wider">Back to Home</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-[#F8F9FC] items-center">
      <View className="w-full max-w-[440px] flex-1 bg-[#F8F9FC] relative shadow-2xl">
        <StatusBar barStyle="dark-content" backgroundColor="#F8F9FC" />

        {/* Top Header */}
        <View className="pt-12 px-5 pb-4 bg-white border-b border-[#EAE3DE] flex-row justify-between items-center">
          <TouchableOpacity onPress={() => navigation.goBack()} className="flex-row items-center">
            <Text className="text-xs font-bold text-[#B8520B]">Close</Text>
          </TouchableOpacity>
          <Text className="text-base font-black text-[#1F130D]">Checkout</Text>
          <View style={{ width: 35 }} />
        </View>

        {/* Form Content */}
        <ScrollView
          ref={scrollViewRef}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 32 }}
          contentContainerClassName="px-5 pt-4 pb-32"
        >
          
          {errors.order ? <Text className="text-xs text-red-500 font-bold mb-4">{errors.order}</Text> : null}

          {/* Service Type Selection */}
          <Text className="text-xs font-bold text-gray-400 uppercase mb-2 ml-1 tracking-wider">Service Type</Text>
          <View className="flex-row mb-5" style={{ gap: 12 }}>
            <TouchableOpacity 
              onPress={() => setServiceType('dine-in')}
              className={`flex-1 flex-row items-center justify-center p-3.5 rounded-2xl border ${serviceType === 'dine-in' ? 'bg-[#FEF7F3] border-[#B8520B]' : 'bg-white border-[#EAE3DE]'}`}
            >
              <Ionicons name="restaurant-outline" size={18} color={serviceType === 'dine-in' ? '#B8520B' : '#757575'} />
              <Text className={`text-xs font-bold ml-2 ${serviceType === 'dine-in' ? 'text-[#B8520B]' : 'text-gray-500'}`}>Dine-in</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              onPress={() => { setServiceType('delivery'); checkDeliveryAccess(); }}
              className={`flex-1 flex-row items-center justify-center p-3.5 rounded-2xl border ${serviceType === 'delivery' ? 'bg-[#FEF7F3] border-[#B8520B]' : 'bg-white border-[#EAE3DE]'}`}
            >
              <Ionicons name="car-outline" size={18} color={serviceType === 'delivery' ? '#B8520B' : '#757575'} />
              <Text className={`text-xs font-bold ml-2 ${serviceType === 'delivery' ? 'text-[#B8520B]' : 'text-gray-500'}`}>Delivery</Text>
            </TouchableOpacity>
          </View>

          {deliveryBlocked && deliveryApproved === null ? (
            <View className="py-12 items-center"><ActivityIndicator size="large" color="#B8520B" /></View>
          ) : deliveryBlocked ? (
            <View className="bg-white rounded-3xl border border-[#EAE3DE] p-6 mb-6 items-center shadow-xs">
              <View className="w-16 h-16 rounded-full items-center justify-center mb-4 border bg-[#FEF7F3] border-[#E8CDBB]">
                <Ionicons name="lock-closed-outline" size={28} color="#B8520B" />
              </View>
              <Text className="text-base font-black text-[#1F130D] text-center mb-1.5">Sorry, you can't access delivery</Text>
              <Text className="text-sm text-gray-600 text-center mb-5">The admin has not approved your account for delivery yet. You can still order dine-in.</Text>
              <TouchableOpacity onPress={() => setServiceType('dine-in')} className="w-full bg-[#B8520B] py-3.5 rounded-xl items-center active:opacity-95">
                <Text className="text-sm font-black text-white">Order Dine-in</Text>
              </TouchableOpacity>
            </View>
          ) : (
          <>
          {/* Customer Form Inputs */}
          <Text className="text-xs font-bold text-gray-400 uppercase mb-2 ml-1 tracking-wider">
            {serviceType === 'delivery' ? 'Delivery Details & Location Pin' : 'Reservation & Guest Details'}
          </Text>
          
          <View className="bg-white rounded-2xl border border-[#EAE3DE] p-4 mb-5 shadow-xs">
            
            {/* Full Name Input */}
            <Text className="text-[10px] font-bold text-gray-500 mb-1">Full Name</Text>
            <TextInput 
              className={`bg-[#F8F9FC] border p-3 rounded-xl text-xs text-[#1F130D] ${errors.fullName ? 'border-red-500' : 'border-[#EAE3DE]'}`} 
              value={fullName} 
              onChangeText={(text) => { setFullName(text); if(errors.fullName) setErrors({...errors, fullName: null}); }} 
              placeholder="Enter full name"
            />
            {errors.fullName ? <Text className="text-[10px] text-red-500 font-bold mt-1 mb-2">{errors.fullName}</Text> : <View className="mb-3" />}

            {/* Email Input */}
            <Text className="text-[10px] font-bold text-gray-500 mb-1">Email Address (Required for Chapa)</Text>
            <TextInput 
              className={`bg-[#F8F9FC] border p-3 rounded-xl text-xs text-[#1F130D] ${errors.email ? 'border-red-500' : 'border-[#EAE3DE]'}`} 
              value={email} 
              onChangeText={(text) => { setEmail(text); if(errors.email) setErrors({...errors, email: null}); }} 
              placeholder="Enter email address"
              keyboardType="email-address"
              autoCapitalize="none"
            />
            {errors.email ? <Text className="text-[10px] text-red-500 font-bold mt-1 mb-2">{errors.email}</Text> : <View className="mb-3" />}

            {serviceType === 'delivery' ? (
              <>
                {/* Street Address Input */}
                <Text className="text-[10px] font-bold text-gray-500 mb-1">Street Address / Landmark</Text>
                <TextInput 
                  className={`bg-[#F8F9FC] border p-3 rounded-xl text-xs text-[#1F130D] ${errors.streetAddress ? 'border-red-500' : 'border-[#EAE3DE]'}`} 
                  value={streetAddress} 
                  onChangeText={(text) => { setStreetAddress(text); if(errors.streetAddress) setErrors({...errors, streetAddress: null}); }} 
                  placeholder="e.g., near Piazza"
                />
                {errors.streetAddress ? <Text className="text-[10px] text-red-500 font-bold mt-1 mb-2">{errors.streetAddress}</Text> : <View className="mb-3" />}

                <View className="flex-row space-x-2 mb-3">
                  <View className="flex-1">
                    <Text className="text-[10px] font-bold text-gray-500 mb-1">City</Text>
                    <TextInput 
                      className={`bg-[#F8F9FC] border p-3 rounded-xl text-xs text-[#1F130D] ${errors.city ? 'border-red-500' : 'border-[#EAE3DE]'}`} 
                      value={city} 
                      onChangeText={(text) => { setCity(text); if(errors.city) setErrors({...errors, city: null}); }} 
                    />
                    {errors.city ? <Text className="text-[10px] text-red-500 font-bold mt-1">{errors.city}</Text> : null}
                  </View>
                  <View className="flex-1">
                    <Text className="text-[10px] font-bold text-gray-500 mb-1">Phone Number</Text>
                    <TextInput 
                      className={`bg-[#F8F9FC] border p-3 rounded-xl text-xs text-[#1F130D] ${errors.phone ? 'border-red-500' : 'border-[#EAE3DE]'}`} 
                      value={phone} 
                      onChangeText={(text) => { setPhone(text); if(errors.phone) setErrors({...errors, phone: null}); }} 
                      placeholder="0911223344"
                      keyboardType="phone-pad"
                    />
                    {errors.phone ? <Text className="text-[10px] text-red-500 font-bold mt-1">{errors.phone}</Text> : null}
                  </View>
                </View>

                {/* Opens the map */}
                <TouchableOpacity
                  onPress={() => setIsMapModalVisible(true)}
                  className={`bg-[#FEF7F3] border py-3.5 px-4 rounded-xl flex-row items-center justify-between active:opacity-90 ${errors.place ? 'border-red-500' : 'border-[#B8520B]/40'}`}
                >
                  <View className="flex-row items-center flex-1 pr-2">
                    <View className="w-8 h-8 bg-[#B8520B]/10 rounded-xl items-center justify-center mr-3">
                      <Ionicons name={place ? 'location' : 'map'} size={16} color="#B8520B" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-xs font-bold text-[#1F130D]" numberOfLines={1}>{place ? place.name : 'Choose your place on the map'}</Text>
                      <Text className="text-[10px] text-[#B8520B] font-semibold">{place ? 'Tap to change' : 'So the driver can find you'}</Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#B8520B" />
                </TouchableOpacity>
                {errors.place ? <Text className="text-[10px] text-red-500 font-bold mt-1">{errors.place}</Text> : null}
                {place && (
                  <TouchableOpacity onPress={() => Linking.openURL(mapUrl(place))} className="mt-2 self-end">
                    <Text className="text-[11px] text-[#B8520B] font-bold underline">Open Map Link ↗</Text>
                  </TouchableOpacity>
                )}
              </>
            ) : (
              <>
                <View className="mb-3">
                  <Text className="text-[10px] font-bold text-gray-500 mb-1">Table Number / Seat</Text>
                  <TextInput 
                    className={`bg-[#F8F9FC] border p-3 rounded-xl text-xs text-[#1F130D] font-bold ${errors.tableNumber ? 'border-red-500' : 'border-[#EAE3DE]'}`} 
                    value={tableNumber} 
                    onChangeText={(text) => { setTableNumber(text); if(errors.tableNumber) setErrors({...errors, tableNumber: null}); }} 
                    placeholder="Enter Table Number (e.g., Table 4)"
                  />
                  {errors.tableNumber ? <Text className="text-[10px] text-red-500 font-bold mt-1">{errors.tableNumber}</Text> : null}
                </View>
                <View className="mb-1">
                  <Text className="text-[10px] font-bold text-gray-500 mb-1">Phone Number</Text>
                  <TextInput 
                    className={`bg-[#F8F9FC] border p-3 rounded-xl text-xs text-[#1F130D] ${errors.phone ? 'border-red-500' : 'border-[#EAE3DE]'}`} 
                    value={phone} 
                    onChangeText={(text) => { setPhone(text); if(errors.phone) setErrors({...errors, phone: null}); }} 
                    keyboardType="phone-pad"
                  />
                  {errors.phone ? <Text className="text-[10px] text-red-500 font-bold mt-1">{errors.phone}</Text> : null}
                </View>
              </>
            )}
          </View>

          {/* Order Amount Summary — one line per cart item with quantity controls */}
          <Text className="text-xs font-bold text-gray-400 uppercase mb-2 ml-1 tracking-wider">Order Amount Summary</Text>
          <View className="bg-white rounded-2xl border border-[#EAE3DE] p-4 mb-5 shadow-xs">
            <OrderFoods
              cart={cartItems}
              menuItems={menuItems}
              currency="Birr"
              onAdd={addFood}
              onRemove={removeFood}
            />

            <View className="flex-row justify-between items-center pt-3 mt-2">
              <Text className="text-xs text-gray-500">Service / Delivery Fee</Text>
              <Text className="text-xs font-bold text-gray-700">Free</Text>
            </View>

            <View className="flex-row justify-between items-center pt-3 mt-2 border-t border-[#EAE3DE]">
              <Text className="text-xs font-black text-[#1F130D]">Total Amount</Text>
              <Text className="text-sm font-black text-[#B8520B]">Birr {totalAmount.toFixed(2)}</Text>
            </View>
          </View>

          {/* Payment Methods */}
          <Text className="text-xs font-bold text-gray-400 uppercase mb-2 ml-1 tracking-wider">Payment Method</Text>
          <View className="bg-white rounded-2xl border border-[#EAE3DE] p-3 mb-6 shadow-xs">
            <TouchableOpacity
              onPress={() => setPaymentMethod('cash')}
              className={`flex-row items-center justify-between p-3 rounded-xl mb-2 ${paymentMethod === 'cash' ? 'bg-[#FEF7F3] border border-[#B8520B]/30' : ''}`}
            >
              <View className="flex-row items-center">
                <View className="w-8 h-8 bg-gray-100 rounded-xl items-center justify-center mr-3">
                  <Ionicons name="cash-outline" size={16} color="#757575" />
                </View>
                <View>
                  <Text className="text-sm font-bold text-[#1F130D]">Cash</Text>
                  <Text className="text-xs text-gray-500">Pay the waiter or delivery driver</Text>
                </View>
              </View>
              <Ionicons name={paymentMethod === 'cash' ? "radio-button-on" : "radio-button-off"} size={16} color="#B8520B" />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setPaymentMethod('bank_transfer')}
              className={`flex-row items-center justify-between p-3 rounded-xl ${paymentMethod === 'bank_transfer' ? 'bg-[#FEF7F3] border border-[#B8520B]/30' : ''}`}
            >
              <View className="flex-row items-center">
                <View className="w-8 h-8 bg-blue-50 rounded-xl items-center justify-center mr-3">
                  <Ionicons name="swap-horizontal-outline" size={16} color="#0052CC" />
                </View>
                <View>
                  <Text className="text-sm font-bold text-[#1F130D]">Bank Transfer</Text>
                  <Text className="text-xs text-gray-500">Transfer manually, then waiter verifies</Text>
                </View>
              </View>
              <Ionicons name={paymentMethod === 'bank_transfer' ? "radio-button-on" : "radio-button-off"} size={16} color="#B8520B" />
            </TouchableOpacity>
          </View>

          {/* Place Order Button */}
          <TouchableOpacity
            onPress={handlePlaceOrder}
            disabled={isSubmittingOrder || cartItems.length === 0}
            className={`w-full bg-[#B8520B] py-4 rounded-2xl items-center shadow-lg flex-row justify-center space-x-2 ${isSubmittingOrder || cartItems.length === 0 ? 'opacity-50' : 'active:opacity-95'} mb-6`}
          >
            {isSubmittingOrder ? (
              <>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text className="text-white font-black text-sm uppercase tracking-wider ml-2">
                  Submitting Order...
                </Text>
              </>
            ) : (
              <>
                <Ionicons name="bag-check-outline" size={18} color="#FFFFFF" />
                <Text className="text-white font-black text-sm uppercase tracking-wider">
                  Place Order for Approval
                </Text>
              </>
            )}
          </TouchableOpacity>
          </>
          )}

        </ScrollView>

        <LocationPicker
          visible={isMapModalVisible}
          value={place}
          onClose={() => setIsMapModalVisible(false)}
          onConfirm={confirmPlace}
        />

      </View>
    </View>
  );
}