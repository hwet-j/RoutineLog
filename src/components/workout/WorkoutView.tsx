import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { fmtSet, fmtVolume, groupByExercise, isPersonalBest, summarize, MUSCLE_LABEL } from '../../lib/workout';
import { useTheme } from '../../theme';
import { useWorkouts } from '../../workoutStore';
import { Button, Card } from '../ui';

/** 하루의 운동을 읽기만 하는 화면 조각: 요약, 종목별 세트, 메모. 고치려면 수정 화면으로 간다 */
export function WorkoutView({ date, emptyText }: { date: string; emptyText?: string }) {
  const t = useTheme();
  const { exerciseById, setsOn, workoutOn, workouts, sets: allSets, exercises } = useWorkouts();
  const sets = setsOn(date);
  const groups = groupByExercise(sets);
  const sum = summarize(sets, exercises);
  const w = workoutOn(date);
  const edit = () => router.push({ pathname: '/workout/edit/[date]', params: { date } });

  if (sets.length === 0 && !w?.note) {
    return (
      <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 24 }}>
        <Ionicons name="barbell-outline" size={40} color={t.faint} />
        <Text style={{ fontSize: 16, fontWeight: '800', color: t.text }}>{emptyText ?? '이 날은 운동 기록이 없어요'}</Text>
        <Button title="운동 기록하기" icon="add" onPress={edit} />
      </Card>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      <Button title="편집" icon="create-outline" kind="soft" onPress={edit} />
      <Card style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
        {[['종목', `${sum.exercises}`], ['세트', `${sum.sets}`], ['총 볼륨', fmtVolume(sum.volume)]].map(([k, v]) => (
          <View key={k} style={{ alignItems: 'center' }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: t.text }}>{v}</Text>
            <Text style={{ fontSize: 12, color: t.sub }}>{k}</Text>
          </View>
        ))}
      </Card>
      {groups.map((g) => {
        const ex = exerciseById.get(g.exerciseId);
        if (!ex) return null;
        const bodyweight = ex.equip === 'bodyweight';
        return (
          <Card key={g.exerciseId} style={{ gap: 4 }}>
            <Pressable onPress={() => router.push({ pathname: '/workout/exercise/[id]', params: { id: ex.id } })} accessibilityRole="button" accessibilityLabel={`${ex.name} 기록 보기`}>
              <Text style={{ fontSize: 17, fontWeight: '800', color: t.text }}>{ex.name}</Text>
              <Text style={{ fontSize: 12, color: t.sub }}>{MUSCLE_LABEL[ex.muscle]}</Text>
            </Pressable>
            {g.sets.map((s) => (
              <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 3 }}>
                <Text style={{ width: 26, textAlign: 'center', fontSize: 12, fontWeight: '800', color: s.warmup ? t.sub : t.primary }}>{s.warmup ? 'W' : s.set_no}</Text>
                <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: s.warmup ? t.sub : t.text }}>{fmtSet(s, ex.metric, bodyweight)}</Text>
                {isPersonalBest(s, workouts, allSets) ? <Text style={{ fontSize: 12, fontWeight: '800', color: t.warn }}>🏆 최고 기록</Text> : null}
              </View>
            ))}
          </Card>
        );
      })}
      {w?.note ? (
        <Card style={{ gap: 4 }}>
          <Text style={{ fontSize: 13, fontWeight: '800', color: t.sub }}>메모</Text>
          <Text style={{ color: t.text }}>{w.note}</Text>
        </Card>
      ) : null}
    </View>
  );
}
