import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, SectionLabel } from '../../../components/ui';
import { fmtDateKo } from '../../../lib/dates';
import { bestOf, EQUIP_LABEL, fmtNum, fmtSet, MUSCLE_LABEL, progression } from '../../../lib/workout';
import { useTheme } from '../../../theme';
import { useWorkouts } from '../../../workoutStore';

/** 한 종목의 최고 기록, 추이, 최근 운동 */
export default function ExerciseStats() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { exerciseById, workouts, sets, setExerciseArchived } = useWorkouts();
  const ex = exerciseById.get(String(id));
  const best = useMemo(() => bestOf(workouts, sets, String(id)), [workouts, sets, id]);
  const prog = useMemo(() => progression(workouts, sets, String(id), 12), [workouts, sets, id]);
  const recent = useMemo(() => [...prog].reverse().slice(0, 6), [prog]);
  if (!ex) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  const sec = ex.metric === 'seconds';
  const bodyweight = ex.equip === 'bodyweight';
  const max = Math.max(1, ...prog.map((p) => (sec ? p.volume : p.top || p.sets)));
  const val = (p: (typeof prog)[number]) => (sec ? p.volume : p.top || p.sets);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ title: ex.name }} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40, gap: 12 }}>
        <Text style={{ color: t.sub }}>{MUSCLE_LABEL[ex.muscle]} · {EQUIP_LABEL[ex.equip]}{ex.builtin ? '' : ' · 내 종목'}</Text>
        {!best.heaviest ? (
          <Card><Text style={{ color: t.sub, textAlign: 'center' }}>아직 이 종목의 기록이 없어요.</Text></Card>
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Card style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: t.sub }}>{sec ? '가장 오래' : '가장 무겁게'}</Text>
                <Text style={{ fontSize: 22, fontWeight: '800', color: t.text }}>{sec ? `${best.heaviest.reps}초` : fmtSet(best.heaviest, ex.metric, bodyweight)}</Text>
                <Text style={{ fontSize: 12, color: t.faint }}>{fmtDateKo(best.heaviest.date)}</Text>
              </Card>
              {!sec && best.e1rm && (
                <Card style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: t.sub }}>추정 1RM</Text>
                  <Text style={{ fontSize: 22, fontWeight: '800', color: t.primary }}>{fmtNum(best.e1rm.e1rm)}kg</Text>
                  <Text style={{ fontSize: 12, color: t.faint }}>{fmtSet(best.e1rm, ex.metric, bodyweight)} 기준</Text>
                </Card>
              )}
            </View>
            <SectionLabel>{sec ? '운동일별 총 시간' : '운동일별 최고 무게'}</SectionLabel>
            <Card style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 110 }}>
                {prog.map((p) => (
                  <View key={p.date} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                    <Text style={{ fontSize: 10, color: t.sub }}>{fmtNum(val(p))}</Text>
                    <View style={{ width: '70%', height: Math.max(4, (val(p) / max) * 80), borderRadius: 6, backgroundColor: t.primary }} />
                  </View>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {prog.map((p) => <Text key={p.date} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: t.faint }}>{p.date.slice(5).replace('-', '/')}</Text>)}
              </View>
            </Card>
            <SectionLabel>최근 운동</SectionLabel>
            {recent.map((p) => (
              <Card key={p.date} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontWeight: '700', color: t.text }}>{fmtDateKo(p.date)}</Text>
                <Text style={{ color: t.sub }}>{sec ? `${p.volume}초` : `${fmtNum(p.top)}kg · ${p.sets}세트`}</Text>
              </Card>
            ))}
          </>
        )}
        {!ex.builtin && (
          <Button title={ex.archived ? '다시 사용하기' : '이 종목 숨기기'} kind="soft" onPress={() => Alert.alert(ex.archived ? '다시 사용할까요?' : '종목 목록에서 숨길까요?', '기록은 그대로 남아요.', [{ text: '취소', style: 'cancel' }, { text: '확인', onPress: () => void setExerciseArchived(ex.id, !ex.archived) }])} />
        )}
      </ScrollView>
    </View>
  );
}
