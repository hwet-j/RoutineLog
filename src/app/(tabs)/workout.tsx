import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MonthGrid } from '../../components/MonthGrid';
import { Card, SectionLabel, Title } from '../../components/ui';
import { WorkoutView } from '../../components/workout/WorkoutView';
import { fmtDateKo, monthKey } from '../../lib/dates';
import { fmtVolume, groupByExercise, MUSCLE_LABEL, MUSCLES, summarize, weekSummary } from '../../lib/workout';
import { useRoutines } from '../../store';
import { useTheme } from '../../theme';
import { useWorkouts } from '../../workoutStore';

export default function WorkoutScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { today } = useRoutines();
  const { workouts, sets, exercises, exerciseById } = useWorkouts();
  const week = useMemo(() => weekSummary(workouts, sets, exercises, today), [workouts, sets, exercises, today]);
  const [month, setMonth] = useState(monthKey(today));
  const logged = useMemo(() => new Set(workouts.filter((w) => sets.some((s) => s.workout_id === w.id)).map((w) => w.date)), [workouts, sets]);
  const past = useMemo(
    () => workouts.filter((w) => w.date.startsWith(month) && w.date !== today && sets.some((s) => s.workout_id === w.id)).sort((a, b) => b.date.localeCompare(a.date)),
    [workouts, sets, today, month],
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top, paddingHorizontal: 16, paddingBottom: insets.bottom + 110, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Title sub={fmtDateKo(today)}>운동</Title>
        {week.days > 0 && (
          <Card style={{ gap: 8 }}>
            <Text style={{ fontSize: 13, fontWeight: '800', color: t.sub }}>최근 7일</Text>
            <Text style={{ fontSize: 17, fontWeight: '800', color: t.text }}>{week.days}일 운동 · {week.sets}세트 · {fmtVolume(week.volume)}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {MUSCLES.filter((m) => week.muscles[m]).map((m) => (
                <View key={m} style={{ backgroundColor: t.primarySoft, borderRadius: 999, paddingHorizontal: 10, height: 26, justifyContent: 'center' }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: t.primary }}>{MUSCLE_LABEL[m]} {week.muscles[m]}세트</Text>
                </View>
              ))}
            </View>
          </Card>
        )}
        <SectionLabel>오늘 운동</SectionLabel>
        <WorkoutView date={today} emptyText="오늘은 아직 운동 기록이 없어요" />
        <SectionLabel>날짜별 기록 (날짜를 누르면 그날 기록 보기)</SectionLabel>
        <MonthGrid month={month} ratio={(d) => (logged.has(d) ? 1 : null)} selected={null} today={today}
          onSelect={(d) => { if (d) router.push({ pathname: '/workout/[date]', params: { date: d } }); }}
          onMonth={(d) => { const [y, m] = month.split('-').map(Number); const n = new Date(y, m - 1 + d, 1); setMonth(`${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`); }} />
        {past.length > 0 && (
          <View style={{ gap: 8 }}>
            <SectionLabel>{month.replace('-', '년 ')}월 운동 기록</SectionLabel>
            {past.map((w) => {
              const ws = sets.filter((s) => s.workout_id === w.id);
              const sum = summarize(ws, exercises);
              const names = groupByExercise(ws).map((g) => exerciseById.get(g.exerciseId)?.name ?? '').filter(Boolean);
              return (
                <Pressable key={w.id} onPress={() => router.push({ pathname: '/workout/[date]', params: { date: w.date } })} accessibilityRole="button" accessibilityLabel={`${fmtDateKo(w.date)} 운동 기록 보기`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: t.card, borderRadius: 16, padding: 14, boxShadow: t.shadow }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: t.text }}>{fmtDateKo(w.date)}</Text>
                    <Text style={{ fontSize: 13, color: t.sub }} numberOfLines={1}>{names.slice(0, 3).join(' · ')}{names.length > 3 ? ` 외 ${names.length - 3}` : ''}</Text>
                    <Text style={{ fontSize: 12, color: t.faint }}>{sum.sets}세트 · {fmtVolume(sum.volume)}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={t.faint} />
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
