import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '../../i18n';
import { Ionicons } from '@expo/vector-icons';

const money = (value) => `ETB ${Number(value || 0).toFixed(2)}`;

export const reportPlace = (report) =>
  report.serviceType === 'delivery' ? 'Delivery' : `Table ${report.table || 'N/A'}`;

// Orders where the cashier received less money than the waiter recorded
export default function WaiterMoneyReports({ reports, missing, onBack }) {
  const openCount = reports.filter((report) => report.status === 'Open').length;

  return (
    <View className="pb-10">
      <TouchableOpacity onPress={onBack} className="flex-row items-center mb-4">
        <Ionicons name="arrow-back" size={18} color="#B8520B" />
        <Text className="text-sm font-bold text-[#B8520B] ml-1.5">Back to orders</Text>
      </TouchableOpacity>

      {/* Total still missing */}
      <View className="bg-[#B8520B] rounded-3xl p-5 mb-5 shadow-md shadow-[#B8520B]/30">
        <View className="flex-row justify-between items-start">
          <View className="flex-1">
            <Text className="text-xs font-bold text-white uppercase tracking-wider">Missing Money</Text>
            <Text className="text-3xl font-black text-white mt-1">{money(missing)}</Text>
          </View>
          <View className="w-11 h-11 rounded-full bg-white items-center justify-center">
            <Ionicons name={openCount > 0 ? 'alert' : 'checkmark'} size={24} color="#B8520B" />
          </View>
        </View>
        <Text className="text-xs text-white mt-2">
          {openCount > 0
            ? `${openCount} ${openCount === 1 ? 'order needs' : 'orders need'} to be settled with the manager`
            : 'You have nothing to settle'}
        </Text>
      </View>

      <Text className="text-xs font-bold text-gray-400 uppercase mb-3 tracking-wider">Messages From Cashier</Text>

      {reports.length === 0 ? (
        <View className="bg-white border border-[#EAE3DE] rounded-3xl p-8 items-center">
          <Ionicons name="shield-checkmark-outline" size={40} color="#16A34A" />
          <Text className="text-sm font-bold text-[#1F130D] mt-3">All your money matches</Text>
          <Text className="text-xs text-gray-500 mt-1 text-center">
            If the cashier receives less than you recorded, it will show here.
          </Text>
        </View>
      ) : reports.map((report) => {
        const resolved = report.status === 'Resolved';
        const percent = report.expected > 0 ? Math.round((report.received / report.expected) * 100) : 0;
        return (
          <View
            key={report._id}
            className={`bg-white border rounded-3xl p-4 mb-4 shadow-sm ${report.seen ? 'border-[#EAE3DE]' : 'border-[#B8520B]'}`}
          >
            <View className="flex-row justify-between items-start mb-1">
              <View className="flex-1 pr-2">
                <View className="flex-row items-center">
                  <Text className="text-base font-black text-[#1F130D]">{reportPlace(report)}</Text>
                  {!report.seen && (
                    <View className="bg-[#F97316] rounded-full px-2 py-0.5 ml-2">
                      <Text className="text-[10px] font-black text-white">NEW</Text>
                    </View>
                  )}
                </View>
                <Text className="text-xs text-gray-500 mt-0.5">Order #{String(report.orderId).slice(-6)}</Text>
              </View>
              <View className={`px-2.5 py-1 rounded-full border ${resolved ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                <Text className={`text-[10px] font-bold ${resolved ? 'text-green-700' : 'text-red-600'}`}>
                  {resolved ? 'Settled' : 'Not settled'}
                </Text>
              </View>
            </View>
            <Text className="text-xs text-gray-600 mb-3">{report.items}</Text>

            <View className="bg-[#F8F9FC] border border-[#EAE3DE] rounded-2xl p-3">
              <View className="flex-row justify-between mb-2">
                <Text className="text-xs text-gray-600">You recorded</Text>
                <Text className="text-xs font-bold text-[#1F130D]">{money(report.expected)}</Text>
              </View>
              <View className="flex-row justify-between mb-2">
                <Text className="text-xs text-gray-600">Cashier received</Text>
                <Text className="text-xs font-bold text-green-700">{money(report.received)}</Text>
              </View>
              <View className="h-2 rounded-full bg-red-200 overflow-hidden mb-3">
                <View className="h-2 bg-green-600" style={{ width: `${percent}%` }} />
              </View>
              <View className="flex-row justify-between items-center border-t border-[#EAE3DE] pt-2.5">
                <Text className="text-sm font-black text-[#1F130D]">Missing</Text>
                <Text className="text-lg font-black text-red-600">{money(report.missing)}</Text>
              </View>
            </View>

            {report.note ? (
              <View className="bg-[#FEF7F3] border border-[#E8CDBB] rounded-2xl p-3 mt-3 flex-row">
                <Ionicons name="chatbubble-ellipses-outline" size={16} color="#B8520B" />
                <Text className="text-xs text-[#1F130D] ml-2 flex-1">{report.note}</Text>
              </View>
            ) : null}

            <Text className="text-[11px] text-gray-500 mt-3">
              {report.cashierName} (cashier), {new Date(report.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
