import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WorkoutView } from '../../components/workout/WorkoutView';
import { addDays, fmtDateKo, isDate } from '../../lib/dates';
import { useRoutines } from '../../store';
import { useTheme } from '../../theme';

/** 하루의 운동 기록 보기 (읽기 전용). 고치기는 '편집' 버튼으로 수정 화면에서 */
export default function WorkoutDate() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { today } = useRoutines();
  const p = useLocalSearchParams<{ date?: string }>();
  const date = isDate(p.date) ? p.date : today;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{
        title: fmtDateKo(date),
        headerRight: () => (
          <Pressable onPress={() => router.push({ pathname: '/workout/edit/[date]', params: { date } })} accessibilityRole="button" accessibilityLabel="이 날 운동 편집" hitSlop={8} style={{ paddingHorizontal: 8 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: t.primary }}>편집</Text>
          </Pressable>
        ),
      }} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <Pressable onPress={() => router.setParams({ date: addDays(date, -1) })} hitSlop={10} accessibilityLabel="전날" style={{ padding: 6 }}><Ionicons name="chevron-back" size={24} color={t.text} /></Pressable>
          <Text style={{ fontSize: 16, fontWeight: '800', color: t.text }}>{fmtDateKo(date)}</Text>
          <Pressable onPress={() => router.setParams({ date: addDays(date, 1) })} hitSlop={10} accessibilityLabel="다음날" style={{ padding: 6 }}><Ionicons name="chevron-forward" size={24} color={t.text} /></Pressable>
        </View>
        <WorkoutView date={date} />
      </ScrollView>
    </View>
  );
}
