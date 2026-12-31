import React, { useState } from 'react';
import { View, TouchableOpacity, ScrollView, Image } from 'react-native';
import { Text, TextInput } from '../i18n';
import { Ionicons } from '@expo/vector-icons';
import { resolveImage } from '../api/backend';

const MAX_RESULTS = 20;

const QuantityButtons = ({ name, quantity, onAdd, onRemove }) => (
  <View className="flex-row items-center bg-white border border-[#E8CDBB] rounded-lg">
    <TouchableOpacity onPress={onRemove} accessibilityLabel={`Remove one ${name}`} className="w-8 h-8 items-center justify-center">
      <Ionicons name={quantity === 1 ? 'trash-outline' : 'remove'} size={15} color="#B8520B" />
    </TouchableOpacity>
    <Text className="text-sm font-black text-[#1F130D] min-w-[20px] text-center">{quantity}</Text>
    <TouchableOpacity onPress={onAdd} accessibilityLabel={`Add one ${name}`} className="w-8 h-8 items-center justify-center">
      <Ionicons name="add" size={15} color="#B8520B" />
    </TouchableOpacity>
  </View>
);

// The foods in an order, with buttons to change amounts and add more.
// Used by the waiter's order form and the customer's checkout.
export default function OrderFoods({ cart, menuItems, currency = 'ETB', onAdd, onRemove, onOpenList }) {
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');

  const photoOf = (dish) => resolveImage(dish?.image || dish?.imageUrl);
  const quantityOf = (id) => cart.find((line) => line.id === id)?.quantity || 0;

  const word = search.trim().toLowerCase();
  const matches = menuItems.filter((dish) =>
    dish.availabilityStatus !== false && `${dish.name} ${dish.category || ''}`.toLowerCase().includes(word));

  return (
    <View>
      {cart.length === 0 && (
        <Text className="text-xs text-gray-600 mb-2">No food yet. Add at least one food.</Text>
      )}

      {cart.map((line) => (
        <View key={line.id} className="flex-row items-center mb-2.5">
          <Image
            source={{ uri: photoOf(menuItems.find((dish) => dish._id === line.id) || line) }}
            className="w-10 h-10 rounded-lg bg-gray-100 mr-2"
          />
          <View className="flex-1 mr-2">
            <Text className="text-xs font-bold text-gray-700" numberOfLines={2}>{line.name}</Text>
            <Text className="text-xs font-bold text-[#B8520B] mt-0.5">{currency} {(line.price * line.quantity).toFixed(2)}</Text>
            {line.quantity > 1 && (
              <Text className="text-[10px] text-gray-500 mt-0.5">{currency} {Number(line.price).toFixed(2)} each</Text>
            )}
          </View>
          <QuantityButtons
            name={line.name}
            quantity={line.quantity}
            onAdd={() => onAdd({ _id: line.id, name: line.name, price: line.price })}
            onRemove={() => onRemove(line.id)}
          />
        </View>
      ))}

      <TouchableOpacity
        onPress={() => {
          setAdding(!adding);
          setSearch('');
          if (!adding) onOpenList?.();
        }}
        className="flex-row items-center justify-center bg-white border border-[#B8520B] rounded-xl py-2.5 mt-1"
      >
        <Ionicons name={adding ? 'checkmark' : 'add'} size={16} color="#B8520B" />
        <Text className="text-xs font-black text-[#B8520B] ml-1">{adding ? 'Done Adding' : 'Add More Food'}</Text>
      </TouchableOpacity>

      {adding && (
        <View className="bg-white border border-[#EAE3DE] rounded-xl p-2 mt-2">
          <View className="flex-row items-center bg-gray-50 border border-gray-300 rounded-lg px-2 mb-2">
            <Ionicons name="search" size={14} color="#9CA3AF" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search food"
              placeholderTextColor="#9CA3AF"
              className="flex-1 px-2 py-2 text-sm"
            />
          </View>
          <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 200 }}>
            {matches.slice(0, MAX_RESULTS).map((dish) => {
              const quantity = quantityOf(dish._id);
              return (
                <View key={dish._id} className="flex-row items-center py-1.5 border-b border-gray-100">
                  <Image source={{ uri: photoOf(dish) }} className="w-10 h-10 rounded-lg bg-gray-100 mr-2" />
                  <View className="flex-1 mr-2">
                    <Text className="text-xs font-bold text-[#1F130D]" numberOfLines={1}>{dish.name}</Text>
                    <Text className="text-[11px] text-gray-500 mt-0.5">{currency} {Number(dish.price).toFixed(2)}</Text>
                  </View>
                  {quantity > 0 ? (
                    <QuantityButtons
                      name={dish.name}
                      quantity={quantity}
                      onAdd={() => onAdd(dish)}
                      onRemove={() => onRemove(dish._id)}
                    />
                  ) : (
                    <TouchableOpacity onPress={() => onAdd(dish)} accessibilityLabel={`Add ${dish.name}`} className="bg-[#B8520B] rounded-lg px-3 py-2">
                      <Text className="text-[11px] font-black text-white">Add</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
            {matches.length === 0 && (
              <Text className="text-xs text-gray-500 text-center py-4">No food found</Text>
            )}
            {matches.length > MAX_RESULTS && (
              <Text className="text-[11px] text-gray-500 text-center py-2">Search to see more foods</Text>
            )}
          </ScrollView>
        </View>
      )}

    </View>
  );
}
