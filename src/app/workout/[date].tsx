import { Ionicons } from '@expo/vector-icons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WorkoutDay } from '../../components/workout/WorkoutDay';
import { addDays, fmtDateKo, isDate } from '../../lib/dates';
import { useRoutines } from '../../store';
import { useTheme } from '../../theme';

/** 지난 날짜(또는 오늘)의 운동 기록 보기·수정 */
export default function WorkoutDate() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { today } = useRoutines();
  const p = useLocalSearchParams<{ date?: string }>();
  const date = isDate(p.date) ? p.date : today;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ title: fmtDateKo(date) }} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <Pressable onPress={() => router.setParams({ date: addDays(date, -1) })} hitSlop={10} accessibilityLabel="전날" style={{ padding: 6 }}><Ionicons name="chevron-back" size={24} color={t.text} /></Pressable>
          <Text style={{ fontSize: 16, fontWeight: '800', color: t.text }}>{fmtDateKo(date)}</Text>
          <Pressable onPress={() => router.setParams({ date: addDays(date, 1) })} hitSlop={10} accessibilityLabel="다음날" style={{ padding: 6 }}><Ionicons name="chevron-forward" size={24} color={t.text} /></Pressable>
        </View>
        <WorkoutDay date={date} />
      </ScrollView>
    </View>
  );
}
