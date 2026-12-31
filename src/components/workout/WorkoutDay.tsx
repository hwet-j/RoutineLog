import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';

import { kvGet, kvSet } from '../../db/repo';
import { getDb } from '../../db';
import {
  fmtNum, fmtSet, fmtVolume, groupByExercise, isPersonalBest, lastPerformance, parseReps, parseWeight, suggestNext, summarize, EQUIP_LABEL, MUSCLE_LABEL,
  type Exercise, type WorkoutSet,
} from '../../lib/workout';
import { useTheme } from '../../theme';
import { useWorkouts } from '../../workoutStore';
import { Button, Card } from '../ui';
import { RestTimer } from './RestTimer';

const REST_KEY = 'workout_rest_sec';

/** 숫자 입력칸 + 좌우 증감 버튼 (헬스장에서 손이 젖어도 누르기 쉽게) */
function Stepper({ label, value, onChange, step, keyboard, width = 92 }: { label: string; value: string; onChange: (v: string) => void; step: number; keyboard: 'decimal-pad' | 'number-pad'; width?: number }) {
  const t = useTheme();
  const bump = (d: number) => {
    const cur = Number((value || '0').replace(',', '.'));
    const next = Math.max(0, Math.round(((Number.isFinite(cur) ? cur : 0) + d) * 4) / 4);
    onChange(fmtNum(next));
  };
  const btn = (txt: string, d: number, l: string) => (
    <Pressable onPress={() => bump(d)} accessibilityRole="button" accessibilityLabel={l} hitSlop={6} style={{ width: 30, height: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: t.input, borderRadius: 10 }}>
      <Text style={{ fontSize: 16, fontWeight: '800', color: t.primary }}>{txt}</Text>
    </Pressable>
  );
  return (
    <View style={{ alignItems: 'center', gap: 2 }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: t.sub }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {btn('−', -step, `${label} 줄이기`)}
        <TextInput value={value} onChangeText={onChange} keyboardType={keyboard} selectTextOnFocus accessibilityLabel={label}
          style={{ width, height: 38, textAlign: 'center', fontSize: 18, fontWeight: '800', color: t.text, backgroundColor: t.input, borderRadius: 10, paddingVertical: 0 }} />
        {btn('+', step, `${label} 늘리기`)}
      </View>
    </View>
  );
}

function SetRow({ s, ex, pr, onSaved }: { s: WorkoutSet; ex: Exercise; pr: boolean; onSaved?: () => void }) {
  const t = useTheme();
  const { editSet, removeSet } = useWorkouts();
  const [editing, setEditing] = useState(false);
  const [w, setW] = useState(fmtNum(s.weight));
  const [r, setR] = useState(String(s.reps));
  const bodyweight = ex.equip === 'bodyweight';
  const sec = ex.metric === 'seconds';

  if (editing) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingVertical: 6 }}>
        {!sec && <Stepper label={bodyweight ? '추가 무게(kg)' : '무게(kg)'} value={w} onChange={setW} step={2.5} keyboard="decimal-pad" width={64} />}
        <Stepper label={sec ? '초' : '횟수'} value={r} onChange={setR} step={1} keyboard="number-pad" width={52} />
        <Pressable onPress={async () => {
          const wv = sec ? 0 : parseWeight(w);
          const rv = parseReps(r);
          if (wv === null || rv === null) return Alert.alert('무게와 횟수를 확인해 주세요', '무게는 0~1000kg, 횟수는 1~999 사이의 숫자예요.');
          await editSet(s.id, { weight: wv, reps: rv });
          setEditing(false);
          onSaved?.();
        }} accessibilityRole="button" accessibilityLabel="세트 저장" style={{ height: 38, paddingHorizontal: 12, borderRadius: 10, backgroundColor: t.primary, justifyContent: 'center' }}>
          <Text style={{ color: t.dark ? '#14102A' : '#fff', fontWeight: '800' }}>저장</Text>
        </Pressable>
        <Pressable onPress={() => Alert.alert('이 세트를 지울까요?', undefined, [{ text: '취소', style: 'cancel' }, { text: '지우기', style: 'destructive', onPress: () => void removeSet(s.id) }])}
          accessibilityRole="button" accessibilityLabel="세트 삭제" style={{ height: 38, justifyContent: 'center' }}><Ionicons name="trash-outline" size={20} color={t.danger} /></Pressable>
      </View>
    );
  }
  return (
    <Pressable onPress={() => setEditing(true)} accessibilityRole="button" accessibilityLabel={`${s.set_no}세트 ${fmtSet(s, ex.metric, bodyweight)} 수정`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: s.warmup ? t.input : t.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 12, fontWeight: '800', color: s.warmup ? t.sub : t.primary }}>{s.warmup ? 'W' : s.set_no}</Text>
      </View>
      <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: s.warmup ? t.sub : t.text }}>{fmtSet(s, ex.metric, bodyweight)}</Text>
      {pr ? <Text style={{ fontSize: 12, fontWeight: '800', color: t.warn }}>🏆 최고 기록</Text> : null}
      <Ionicons name="create-outline" size={16} color={t.faint} />
    </Pressable>
  );
}

function ExerciseCard({ date, ex, sets, onAdded }: { date: string; ex: Exercise; sets: WorkoutSet[]; onAdded: () => void }) {
  const t = useTheme();
  const { workouts, sets: allSets, addSetTo, removeExercise } = useWorkouts();
  const sec = ex.metric === 'seconds';
  const bodyweight = ex.equip === 'bodyweight';
  const last = useMemo(() => lastPerformance(workouts, allSets, ex.id, date), [workouts, allSets, ex.id, date]);
  const sug = suggestNext(sets, last);
  const [w, setW] = useState(sug ? fmtNum(sug.weight) : '');
  const [r, setR] = useState(sug ? String(sug.reps) : sec ? '30' : '10');
  const [warm, setWarm] = useState(false);
  // 세트를 추가하면(sets 길이가 바뀌면) 다음 세트의 기본값으로 갱신한다
  useEffect(() => {
    const n = suggestNext(sets, last);
    if (n) { setW(fmtNum(n.weight)); setR(String(n.reps)); }
  }, [sets.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async () => {
    const wv = sec ? 0 : parseWeight(w === '' ? '0' : w);
    const rv = parseReps(r);
    if (wv === null || rv === null) return Alert.alert('무게와 횟수를 확인해 주세요', '무게는 0~1000kg, 횟수는 1~999 사이의 숫자예요.');
    if (wv === 0 && !bodyweight && !sec) return Alert.alert('무게를 입력해 주세요', '맨몸 운동이 아니면 무게가 필요해요.');
    await addSetTo(date, ex.id, wv, rv, warm);
    setWarm(false);
    onAdded();
  };
  const working = sets.filter((s) => !s.warmup).length;

  return (
    <Card style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable onPress={() => router.push({ pathname: '/workout/exercise/[id]', params: { id: ex.id } })} accessibilityRole="button" accessibilityLabel={`${ex.name} 기록 보기`} style={{ flex: 1 }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: t.text }} numberOfLines={1}>{ex.name}</Text>
          <Text style={{ fontSize: 12, color: t.sub }}>{MUSCLE_LABEL[ex.muscle]} · {EQUIP_LABEL[ex.equip]}{last ? ` · 지난번 ${fmtSet(last.sets[last.sets.length - 1], ex.metric, bodyweight)}` : ''}</Text>
        </Pressable>
        <Pressable onPress={() => Alert.alert(`${ex.name} 을(를) 이 운동에서 뺄까요?`, sets.length ? `${sets.length}개 세트가 함께 지워져요.` : undefined, [{ text: '취소', style: 'cancel' }, { text: '빼기', style: 'destructive', onPress: () => void removeExercise(date, ex.id) }])}
          accessibilityRole="button" accessibilityLabel={`${ex.name} 빼기`} hitSlop={8}><Ionicons name="close" size={20} color={t.faint} /></Pressable>
      </View>
      {sets.map((s) => <SetRow key={s.id} s={s} ex={ex} pr={isPersonalBest(s, workouts, allSets)} />)}
      <View style={{ height: 1, backgroundColor: t.line, marginVertical: 4 }} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
        {!sec && <Stepper label={bodyweight ? '추가 무게(kg)' : '무게(kg)'} value={w} onChange={setW} step={2.5} keyboard="decimal-pad" width={62} />}
        <Stepper label={sec ? '초' : '횟수'} value={r} onChange={setR} step={sec ? 5 : 1} keyboard="number-pad" width={50} />
        <Pressable onPress={() => setWarm((v) => !v)} accessibilityRole="button" accessibilityState={{ selected: warm }} accessibilityLabel="워밍업 세트"
          style={{ height: 38, paddingHorizontal: 10, borderRadius: 10, backgroundColor: warm ? t.warn : t.input, justifyContent: 'center' }}>
          <Text style={{ fontWeight: '800', fontSize: 12, color: warm ? '#fff' : t.sub }}>워밍업</Text>
        </Pressable>
      </View>
      <Button title={`${working + (warm ? 0 : 1)}세트 추가`} icon="add" onPress={() => void add()} />
    </Card>
  );
}

/** 하루의 운동 편집 화면: 종목 카드(세트 목록 + 입력), 쉬는 시간 타이머, 요약 */
export function WorkoutDay({ date }: { date: string }) {
  const t = useTheme();
  const { exerciseById, setsOn, draftsOn, workoutOn, saveNote, removeWorkoutOn, exercises } = useWorkouts();
  const [rest, setRest] = useState(90);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    getDb().then((db) => kvGet(db, REST_KEY)).then((v) => { if (v != null && /^\d+$/.test(v)) setRest(Number(v)); }).catch(() => {});
  }, []);
  const setRestPersist = (s: number) => {
    setRest(s);
    getDb().then((db) => kvSet(db, REST_KEY, String(s))).catch(() => {});
  };

  const sets = setsOn(date);
  const groups = groupByExercise(sets);
  const ids = [...groups.map((g) => g.exerciseId), ...draftsOn(date).filter((d) => !groups.some((g) => g.exerciseId === d))];
  const sum = summarize(sets, exercises);
  const w = workoutOn(date);
  const [note, setNote] = useState(w?.note ?? '');
  useEffect(() => setNote(w?.note ?? ''), [w?.note]);

  return (
    <View style={{ gap: 12 }}>
      {sets.length > 0 && (
        <Card style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
          {[['종목', `${sum.exercises}`], ['세트', `${sum.sets}`], ['총 볼륨', fmtVolume(sum.volume)]].map(([k, v]) => (
            <View key={k} style={{ alignItems: 'center' }}>
              <Text style={{ fontSize: 22, fontWeight: '800', color: t.text }}>{v}</Text>
              <Text style={{ fontSize: 12, color: t.sub }}>{k}</Text>
            </View>
          ))}
        </Card>
      )}
      <RestTimer seconds={rest} onChange={setRestPersist} startKey={tick} />
      {ids.length === 0 ? (
        <Card style={{ alignItems: 'center', gap: 6, paddingVertical: 24 }}>
          <Ionicons name="barbell-outline" size={40} color={t.faint} />
          <Text style={{ fontSize: 16, fontWeight: '800', color: t.text }}>오늘 할 운동을 골라 보세요</Text>
          <Text style={{ color: t.sub, textAlign: 'center' }}>{'종목을 고르고 세트마다 무게와 횟수를 기록해요.\n지난번 기록이 자동으로 채워져요.'}</Text>
        </Card>
      ) : (
        ids.map((id) => {
          const ex = exerciseById.get(id);
          if (!ex) return null;
          return <ExerciseCard key={id} date={date} ex={ex} sets={groups.find((g) => g.exerciseId === id)?.sets ?? []} onAdded={() => setTick((n) => n + 1)} />;
        })
      )}
      <Button title="종목 추가" icon="add" kind={ids.length ? 'soft' : 'primary'} onPress={() => router.push({ pathname: '/workout/pick', params: { date } })} />
      {(sets.length > 0 || w) && (
        <Card style={{ gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: '800', color: t.sub }}>오늘 메모</Text>
          <TextInput value={note} onChangeText={setNote} maxLength={2000} onBlur={() => { if ((w?.note ?? '') !== note.trim()) void saveNote(date, { note: note.trim() }); }} multiline placeholder="컨디션, 느낀 점…" placeholderTextColor={t.faint}
            style={{ minHeight: 44, color: t.text, backgroundColor: t.input, borderRadius: 12, padding: 10, textAlignVertical: 'top' }} accessibilityLabel="운동 메모" />
          {w && <Button title="이 날 운동 기록 지우기" kind="danger" onPress={() => Alert.alert('이 날의 운동 기록을 모두 지울까요?', undefined, [{ text: '취소', style: 'cancel' }, { text: '지우기', style: 'destructive', onPress: () => void removeWorkoutOn(date) }])} />}
        </Card>
      )}
    </View>
  );
}
