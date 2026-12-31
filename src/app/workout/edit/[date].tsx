import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '../../../components/ui';
import { WorkoutDay } from '../../../components/workout/WorkoutDay';
import { addDays, fmtDateKo, isDate } from '../../../lib/dates';
import { useRoutines } from '../../../store';
import { useTheme } from '../../../theme';
import { useWorkouts } from '../../../workoutStore';

/** 하루의 운동 편집: 날짜 바꾸기(이미 기록이 있는 날이면 합치기) + 종목·세트·메모 편집 */
export default function WorkoutEdit() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { today } = useRoutines();
  const { workoutOn, moveWorkoutDate } = useWorkouts();
  const p = useLocalSearchParams<{ date?: string }>();
  const date = isDate(p.date) ? p.date : today;

  const moveTo = (to: string) => {
    if (to === date) return;
    const go = async () => {
      await moveWorkoutDate(date, to);
      router.setParams({ date: to });
    };
    if (workoutOn(to)) {
      Alert.alert(`${fmtDateKo(to)}에는 이미 운동 기록이 있어요`, '두 기록을 하나로 합칠까요? (세트와 메모가 합쳐져요)', [{ text: '취소', style: 'cancel' }, { text: '합치기', onPress: () => void go() }]);
    } else void go();
  };
  const quick: [string, string][] = [['오늘', today], ['어제', addDays(today, -1)], ['그저께', addDays(today, -2)]];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{
        title: '운동 편집',
        headerRight: () => (
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="편집 끝내기" hitSlop={8} style={{ paddingHorizontal: 8 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: t.primary }}>완료</Text>
          </Pressable>
        ),
      }} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: 10 }}>
          <Text style={{ fontSize: 13, fontWeight: '800', color: t.sub }}>운동한 날짜</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable onPress={() => moveTo(addDays(date, -1))} hitSlop={10} accessibilityLabel="하루 전으로 옮기기" style={{ padding: 6 }}><Ionicons name="chevron-back" size={24} color={t.text} /></Pressable>
            <Text style={{ fontSize: 18, fontWeight: '800', color: t.text }}>{fmtDateKo(date)}</Text>
            <Pressable onPress={() => moveTo(addDays(date, 1))} hitSlop={10} accessibilityLabel="하루 뒤로 옮기기" style={{ padding: 6 }}><Ionicons name="chevron-forward" size={24} color={t.text} /></Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {quick.map(([label, d]) => (
              <Pressable key={label} onPress={() => moveTo(d)} accessibilityRole="button" accessibilityState={{ selected: d === date }} accessibilityLabel={`${label}로 날짜 변경`}
                style={{ paddingHorizontal: 12, height: 32, borderRadius: 999, justifyContent: 'center', backgroundColor: d === date ? t.primary : t.input }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: d === date ? (t.dark ? '#14102A' : '#fff') : t.sub }}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
        <WorkoutDay date={date} />
      </ScrollView>
    </View>
  );
}
