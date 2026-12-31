import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MonthGrid } from '../../components/MonthGrid';
import { Card, SectionLabel } from '../../components/ui';
import { WorkoutView } from '../../components/workout/WorkoutView';
import { fmtDateKo, monthKey } from '../../lib/dates';
import { EQUIP_LABEL, fmtVolume, groupByExercise, MUSCLE_LABEL, MUSCLES, summarize, weekSummary } from '../../lib/workout';
import { useRoutines } from '../../store';
import { useTheme } from '../../theme';
import { useWorkouts } from '../../workoutStore';

type Seg = 'today' | 'log' | 'moves';
const SEGS: [Seg, string][] = [['today', '오늘'], ['log', '기록'], ['moves', '종목']];

/** 운동 탭: 복약·습관 루틴과 구분되는 주황색 영역. 오늘 / 기록(달력) / 종목 세 칸으로 나뉜다 (모두 읽기 전용, 고치기는 '편집') */
export default function WorkoutScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { today } = useRoutines();
  const { workouts, sets, exercises, exerciseById } = useWorkouts();
  const [seg, setSeg] = useState<Seg>('today');
  const week = useMemo(() => weekSummary(workouts, sets, exercises, today), [workouts, sets, exercises, today]);
  const [month, setMonth] = useState(monthKey(today));
  const logged = useMemo(() => new Set(workouts.filter((w) => sets.some((s) => s.workout_id === w.id)).map((w) => w.date)), [workouts, sets]);
  const past = useMemo(
    () => workouts.filter((w) => w.date.startsWith(month) && sets.some((s) => s.workout_id === w.id)).sort((a, b) => b.date.localeCompare(a.date)),
    [workouts, sets, month],
  );
  const mine = useMemo(() => exercises.filter((e) => !e.archived), [exercises]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 110, gap: 12 }} keyboardShouldPersistTaps="handled" stickyHeaderIndices={[0]}>
        <View style={{ backgroundColor: t.workout, paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 12, gap: 10, borderBottomLeftRadius: 20, borderBottomRightRadius: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="barbell" size={26} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 24, fontWeight: '800', color: '#fff' }}>운동</Text>
              <Text style={{ fontSize: 13, color: '#FFEDD5' }}>{fmtDateKo(today)}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 12, color: '#FFEDD5' }}>최근 7일</Text>
              <Text style={{ fontSize: 15, fontWeight: '800', color: '#fff' }}>{week.days}일 · {week.sets}세트</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.18)', borderRadius: 12, padding: 3 }}>
            {SEGS.map(([k, label]) => (
              <Pressable key={k} onPress={() => setSeg(k)} accessibilityRole="tab" accessibilityState={{ selected: seg === k }} accessibilityLabel={`운동 ${label}`}
                style={{ flex: 1, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: seg === k ? '#fff' : 'transparent' }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: seg === k ? t.workout : '#fff' }}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          {seg === 'today' && (
            <>
              {week.days > 0 && (
                <Card style={{ gap: 8 }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: t.sub }}>최근 7일</Text>
                  <Text style={{ fontSize: 17, fontWeight: '800', color: t.text }}>{week.days}일 운동 · {week.sets}세트 · {fmtVolume(week.volume)}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {MUSCLES.filter((m) => week.muscles[m]).map((m) => (
                      <View key={m} style={{ backgroundColor: t.workoutSoft, borderRadius: 999, paddingHorizontal: 10, height: 26, justifyContent: 'center' }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: t.workout }}>{MUSCLE_LABEL[m]} {week.muscles[m]}세트</Text>
                      </View>
                    ))}
                  </View>
                </Card>
              )}
              <SectionLabel>오늘 운동</SectionLabel>
              <WorkoutView date={today} emptyText="오늘은 아직 운동 기록이 없어요" />
            </>
          )}

          {seg === 'log' && (
            <>
              <SectionLabel>날짜를 누르면 그날 기록을 봐요</SectionLabel>
              <MonthGrid month={month} ratio={(d) => (logged.has(d) ? 1 : null)} selected={null} today={today}
                onSelect={(d) => { if (d) router.push({ pathname: '/workout/[date]', params: { date: d } }); }}
                onMonth={(d) => { const [y, m] = month.split('-').map(Number); const n = new Date(y, m - 1 + d, 1); setMonth(`${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`); }} />
              <SectionLabel>{month.replace('-', '년 ')}월 운동 기록</SectionLabel>
              {past.length === 0 ? <Text style={{ color: t.sub, textAlign: 'center', paddingVertical: 12 }}>이 달에는 운동 기록이 없어요</Text> : past.map((w) => {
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
            </>
          )}

          {seg === 'moves' && MUSCLES.map((m) => {
            const list = mine.filter((e) => e.muscle === m);
            if (!list.length) return null;
            return (
              <View key={m} style={{ gap: 6 }}>
                <SectionLabel>{MUSCLE_LABEL[m]}</SectionLabel>
                {list.map((e) => (
                  <Pressable key={e.id} onPress={() => router.push({ pathname: '/workout/exercise/[id]', params: { id: e.id } })} accessibilityRole="button" accessibilityLabel={`${e.name} 기록 보기`}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.card, borderRadius: 14, padding: 13 }}>
                    <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: t.text }}>{e.name}</Text>
                    <Text style={{ fontSize: 12, color: t.sub }}>{EQUIP_LABEL[e.equip]}</Text>
                    <Ionicons name="chevron-forward" size={16} color={t.faint} />
                  </Pressable>
                ))}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}
