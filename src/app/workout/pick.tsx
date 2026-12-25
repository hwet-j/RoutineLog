import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Chip, SectionLabel } from '../../components/ui';
import { isDate } from '../../lib/dates';
import { EQUIPS, EQUIP_LABEL, MUSCLES, MUSCLE_LABEL, recentExerciseIds, searchExercises, validateExerciseName, type Equip, type Muscle } from '../../lib/workout';
import { useRoutines } from '../../store';
import { useTheme } from '../../theme';
import { useWorkouts } from '../../workoutStore';

/** 종목 고르기: 검색, 부위·기구 필터, 최근 종목, 직접 만들기 */
export default function PickExercise() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { today } = useRoutines();
  const p = useLocalSearchParams<{ date?: string }>();
  const date = isDate(p.date) ? p.date : today;
  const { exercises, workouts, sets, exerciseById, addDraft, createExercise } = useWorkouts();
  const [text, setText] = useState('');
  const [muscle, setMuscle] = useState<Muscle | null>(null);
  const [equip, setEquip] = useState<Equip | null>(null);
  const [making, setMaking] = useState(false);
  const [name, setName] = useState('');
  const [nEquip, setNEquip] = useState<Equip>('dumbbell');
  const [nMuscle, setNMuscle] = useState<Muscle>('chest');

  const results = useMemo(() => searchExercises(exercises, { text, muscle, equip }), [exercises, text, muscle, equip]);
  const recent = useMemo(() => (text || muscle || equip ? [] : recentExerciseIds(workouts, sets).map((id) => exerciseById.get(id)).filter((e) => e && !e.archived)), [workouts, sets, exerciseById, text, muscle, equip]);

  const pick = (id: string) => {
    addDraft(date, id);
    router.back();
  };
  const row = (e: { id: string; name: string; muscle: Muscle; equip: Equip; builtin: number }) => (
    <Pressable key={e.id} onPress={() => pick(e.id)} accessibilityRole="button" accessibilityLabel={`${e.name} 추가`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.card, borderRadius: 14, padding: 13 }}>
      <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: t.text }}>{e.name}</Text>
      <Text style={{ fontSize: 12, color: t.sub }}>{MUSCLE_LABEL[e.muscle]} · {EQUIP_LABEL[e.equip]}{e.builtin ? '' : ' · 내 종목'}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40, gap: 10 }} keyboardShouldPersistTaps="handled">
        <TextInput value={text} onChangeText={setText} placeholder="종목 검색 (예: 벤치, 데드)" placeholderTextColor={t.faint} accessibilityLabel="종목 검색"
          style={{ height: 46, borderRadius: 14, paddingHorizontal: 14, fontSize: 16, color: t.text, backgroundColor: t.card }} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          <Chip small label="전체 부위" on={!muscle} onPress={() => setMuscle(null)} />
          {MUSCLES.map((m) => <Chip key={m} small label={MUSCLE_LABEL[m]} on={muscle === m} onPress={() => setMuscle(muscle === m ? null : m)} />)}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          <Chip small label="전체 기구" on={!equip} onPress={() => setEquip(null)} color="#2563EB" />
          {EQUIPS.map((q) => <Chip key={q} small label={EQUIP_LABEL[q]} on={equip === q} onPress={() => setEquip(equip === q ? null : q)} color="#2563EB" />)}
        </ScrollView>
        {recent.length > 0 && (
          <View style={{ gap: 6 }}>
            <SectionLabel>최근에 한 종목</SectionLabel>
            {recent.map((e) => row(e!))}
          </View>
        )}
        <SectionLabel>{results.length}개 종목</SectionLabel>
        {results.map(row)}
        {results.length === 0 && <Text style={{ color: t.sub, textAlign: 'center', paddingVertical: 16 }}>찾는 종목이 없어요. 아래에서 직접 만들어 보세요.</Text>}
        {!making ? (
          <Button title="새 종목 직접 만들기" kind="soft" icon="add" onPress={() => { setMaking(true); setName(text.trim().slice(0, 80)); }} />
        ) : (
          <Card style={{ gap: 10 }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: t.text }}>새 종목</Text>
            <TextInput value={name} onChangeText={setName} maxLength={80} placeholder="종목 이름" placeholderTextColor={t.faint} accessibilityLabel="새 종목 이름"
              style={{ height: 44, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: t.text, backgroundColor: t.input }} />
            <Text style={{ fontSize: 12, fontWeight: '700', color: t.sub }}>기구</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{EQUIPS.map((q) => <Chip key={q} small label={EQUIP_LABEL[q]} on={nEquip === q} onPress={() => setNEquip(q)} />)}</View>
            <Text style={{ fontSize: 12, fontWeight: '700', color: t.sub }}>부위</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{MUSCLES.map((m) => <Chip key={m} small label={MUSCLE_LABEL[m]} on={nMuscle === m} onPress={() => setNMuscle(m)} />)}</View>
            <Button title="만들고 추가" onPress={async () => {
              const err = validateExerciseName(name, exercises);
              if (err) return Alert.alert(err);
              const id = await createExercise({ name: name.trim(), equip: nEquip, muscle: nMuscle });
              pick(id);
            }} />
          </Card>
        )}
      </ScrollView>
    </View>
  );
}
