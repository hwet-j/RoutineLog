import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, Vibration, View } from 'react-native';

import { fmtClock } from '../../lib/workout';
import { useTheme } from '../../theme';

export const REST_CHOICES = [60, 90, 120, 180];

/** 세트 사이 쉬는 시간 타이머. 앱이 열려 있는 동안 동작하고, 끝나면 진동한다. `startKey` 가 바뀔 때마다(세트 추가) 자동으로 다시 시작 */
export function RestTimer({ seconds, onChange, startKey }: { seconds: number; onChange: (s: number) => void; startKey: number }) {
  const t = useTheme();
  const [left, setLeft] = useState(0);
  const endAt = useRef(0);
  const seen = useRef(startKey);

  // 세트를 추가하면 (쉬는 시간이 0 이 아닐 때) 타이머 시작
  useEffect(() => {
    if (startKey !== seen.current) {
      seen.current = startKey;
      if (seconds > 0) {
        endAt.current = Date.now() + seconds * 1000;
        setLeft(seconds);
      }
    }
  }, [startKey, seconds]);

  useEffect(() => {
    if (left <= 0) return;
    const id = setInterval(() => {
      const rest = Math.max(0, Math.round((endAt.current - Date.now()) / 1000));
      setLeft(rest);
      if (rest === 0) Vibration.vibrate([0, 300, 150, 300]);
    }, 500);
    return () => clearInterval(id);
  }, [left > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={{ backgroundColor: left > 0 ? t.primarySoft : t.card, borderRadius: 16, padding: 12, gap: 8, boxShadow: t.shadow }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ fontSize: 13, fontWeight: '800', color: t.sub }}>쉬는 시간</Text>
        <Text style={{ flex: 1, fontSize: left > 0 ? 26 : 15, fontWeight: '800', color: left > 0 ? t.primary : t.faint }} accessibilityLabel={left > 0 ? `남은 시간 ${fmtClock(left)}` : '타이머 대기 중'}>
          {left > 0 ? fmtClock(left) : seconds > 0 ? '세트를 추가하면 시작해요' : '꺼짐'}
        </Text>
        {left > 0 ? (
          <Pressable onPress={() => setLeft(0)} accessibilityRole="button" accessibilityLabel="타이머 끄기"><Text style={{ color: t.primary, fontWeight: '800' }}>건너뛰기</Text></Pressable>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[0, ...REST_CHOICES].map((s) => (
          <Pressable key={s} onPress={() => onChange(s)} accessibilityRole="button" accessibilityState={{ selected: seconds === s }}
            style={{ paddingHorizontal: 12, height: 30, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: seconds === s ? t.primary : t.input }}>
            <Text style={{ fontWeight: '700', fontSize: 12, color: seconds === s ? (t.dark ? '#14102A' : '#fff') : t.text }}>{s === 0 ? '끔' : s >= 60 && s % 60 === 0 ? `${s / 60}분` : `${s}초`}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
