import { Stack, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WorkoutDay } from '../../components/workout/WorkoutDay';
import { fmtDateKo, isDate } from '../../lib/dates';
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
        <WorkoutDay date={date} />
      </ScrollView>
    </View>
  );
}
