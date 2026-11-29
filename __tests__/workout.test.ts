import {
  BUILTIN_EXERCISES, bestOf, epley, fmtClock, fmtSet, fmtVolume, groupByExercise, isPersonalBest, lastPerformance, parseReps, parseWeight, progression,
  recentExerciseIds, renumber, searchExercises, setVolume, suggestNext, summarize, validateExerciseName, weekSummary,
  type Exercise, type Workout, type WorkoutSet,
} from '../src/lib/workout';

const ex = (o: Partial<Exercise> & { id: string; name: string }): Exercise => ({ equip: 'barbell', muscle: 'chest', metric: 'reps', builtin: 0, archived: 0, created_at: '2026-11-01T00:00:00Z', ...o });
const wk = (id: string, date: string): Workout => ({ id, date, title: null, note: null, created_at: `${date}T09:00:00Z` });
let n = 0;
const st = (workout_id: string, exercise_id: string, set_no: number, weight: number, reps: number, o: Partial<WorkoutSet> = {}): WorkoutSet =>
  ({ id: `s${++n}`, workout_id, exercise_id, set_no, weight, reps, warmup: 0, note: null, done_at: `2026-11-20T10:${String(set_no).padStart(2, '0')}:00Z`, ...o });

test('내장 종목: 이름·id 중복 없음, 벤치프레스·데드리프트 포함, 모든 부위·기구 분류', () => {
  const ids = BUILTIN_EXERCISES.map((e) => e.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(new Set(BUILTIN_EXERCISES.map((e) => e.name)).size).toBe(ids.length);
  expect(BUILTIN_EXERCISES.find((e) => e.id === 'ex_bench_press')).toMatchObject({ name: '벤치프레스', equip: 'barbell', muscle: 'chest' });
  expect(BUILTIN_EXERCISES.find((e) => e.id === 'ex_deadlift')?.name).toBe('데드리프트');
  expect(BUILTIN_EXERCISES.find((e) => e.id === 'ex_plank')?.metric).toBe('seconds');
  for (const m of ['chest', 'back', 'shoulder', 'legs', 'arms', 'core']) expect(BUILTIN_EXERCISES.some((e) => e.muscle === m)).toBe(true);
  for (const q of ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight']) expect(BUILTIN_EXERCISES.some((e) => e.equip === q)).toBe(true);
  expect(BUILTIN_EXERCISES.every((e) => e.builtin === 1 && !e.archived)).toBe(true);
});

test('종목 검색: 공백 무시·부분 일치·부위·기구 필터·보관 제외', () => {
  const list = [...BUILTIN_EXERCISES.map((e) => ({ ...e, created_at: '' })), ex({ id: 'u1', name: '내 벤치 변형', archived: 1 })];
  expect(searchExercises(list, { text: '벤치' }).map((e) => e.name)).toContain('벤치프레스');
  expect(searchExercises(list, { text: '인클라인 벤치' }).length).toBeGreaterThan(0);
  expect(searchExercises(list, { text: '인클라인벤치' }).length).toBe(searchExercises(list, { text: '인클라인 벤치' }).length);
  expect(searchExercises(list, { text: '벤치' }).some((e) => e.id === 'u1')).toBe(false);
  expect(searchExercises(list, { muscle: 'legs', equip: 'machine' }).every((e) => e.muscle === 'legs' && e.equip === 'machine')).toBe(true);
  expect(searchExercises(list, { text: 'ㅋㅋㅋ없음' })).toEqual([]);
});

test('새 종목 이름 검증', () => {
  const list = [ex({ id: 'a', name: '내 운동' })];
  expect(validateExerciseName('  ', list)).toMatch(/입력/);
  expect(validateExerciseName('가'.repeat(41), list)).toMatch(/40자/);
  expect(validateExerciseName('내 운동', list)).toMatch(/이미/);
  expect(validateExerciseName('내운동', list)).toMatch(/이미/);
  expect(validateExerciseName('새 운동', list)).toBeNull();
});

test('무게·횟수 입력 파싱', () => {
  expect(parseWeight('60')).toBe(60);
  expect(parseWeight('62.5kg')).toBe(62.5);
  expect(parseWeight('62,5')).toBe(62.5);
  expect(parseWeight('62.6')).toBe(62.5);
  expect(parseWeight('0')).toBe(0);
  expect(parseWeight('-5')).toBeNull();
  expect(parseWeight('1001')).toBeNull();
  expect(parseWeight('abc')).toBeNull();
  expect(parseWeight('')).toBeNull();
  expect(parseReps('8')).toBe(8);
  expect(parseReps('12회')).toBe(12);
  expect(parseReps('0')).toBeNull();
  expect(parseReps('1000')).toBeNull();
  expect(parseReps('8.5')).toBeNull();
});

test('볼륨·1RM·표기', () => {
  expect(setVolume({ weight: 60, reps: 8, warmup: 0 })).toBe(480);
  expect(setVolume({ weight: 60, reps: 8, warmup: 1 })).toBe(0);
  expect(epley(100, 1)).toBe(100);
  expect(epley(100, 5)).toBe(116.7);
  expect(epley(0, 10)).toBe(0);
  expect(fmtSet({ weight: 60, reps: 8 })).toBe('60kg × 8');
  expect(fmtSet({ weight: 62.5, reps: 5 })).toBe('62.5kg × 5');
  expect(fmtSet({ weight: 0, reps: 12 })).toBe('맨몸 × 12');
  expect(fmtSet({ weight: 10, reps: 8 }, 'reps', true)).toBe('+10kg × 8');
  expect(fmtSet({ weight: 0, reps: 60 }, 'seconds')).toBe('60초');
  expect(fmtVolume(4800)).toBe('4,800kg');
  expect(fmtVolume(12500)).toBe('12.5t');
  expect(fmtClock(90)).toBe('1:30');
  expect(fmtClock(5)).toBe('0:05');
  expect(fmtClock(-3)).toBe('0:00');
});

test('종목별 묶기와 요약: 워밍업은 세트 수·볼륨에서 제외', () => {
  const sets = [st('w1', 'ex_bench_press', 1, 40, 10, { warmup: 1 }), st('w1', 'ex_bench_press', 2, 60, 8), st('w1', 'ex_deadlift', 1, 100, 5, { done_at: '2026-11-20T11:00:00Z' })];
  const g = groupByExercise(sets);
  expect(g.map((x) => x.exerciseId)).toEqual(['ex_bench_press', 'ex_deadlift']);
  expect(g[0].sets.map((s) => s.set_no)).toEqual([1, 2]);
  const exs = BUILTIN_EXERCISES.map((e) => ({ ...e, created_at: '' }));
  expect(summarize(sets, exs)).toEqual({ exercises: 2, sets: 2, volume: 980, muscles: { chest: 1, back: 1 } });
});

test('지난 기록 불러오기와 다음 세트 기본값', () => {
  const W = [wk('w1', '2026-11-10'), wk('w2', '2026-11-17'), wk('w3', '2026-11-24')];
  const sets = [
    st('w1', 'b', 1, 50, 10), st('w2', 'b', 1, 55, 8), st('w2', 'b', 2, 55, 7), st('w2', 'b', 3, 40, 12, { warmup: 1 }), st('w3', 'b', 1, 60, 5),
  ];
  const last = lastPerformance(W, sets, 'b', '2026-11-24');
  expect(last?.date).toBe('2026-11-17');
  expect(last?.sets.map((s) => [s.weight, s.reps])).toEqual([[55, 8], [55, 7]]);
  expect(lastPerformance(W, sets, 'b', '2026-11-10')).toBeNull();
  expect(lastPerformance(W, sets, 'zzz', '2026-12-01')).toBeNull();
  // 오늘 아직 없음 → 지난번 첫 세트, 둘째 세트는 지난번 둘째 세트, 그 뒤는 방금 한 세트
  expect(suggestNext([], last)).toEqual({ weight: 55, reps: 8 });
  expect(suggestNext([st('w4', 'b', 1, 57.5, 6)], last)).toEqual({ weight: 57.5, reps: 6 });
  // 워밍업만 했으면 본 세트는 아직 0번째라서 지난번 첫 세트를 제안한다
  expect(suggestNext([st('w4', 'b', 1, 40, 10, { warmup: 1 })], last)).toEqual({ weight: 55, reps: 8 });
  // 본 세트 1개를 했고 지난번 기록이 있어도, 방금 한 세트가 우선
  expect(suggestNext([st('w4', 'b', 1, 40, 10, { warmup: 1 }), st('w4', 'b', 2, 57.5, 6)], last)).toEqual({ weight: 57.5, reps: 6 });
  expect(suggestNext([], null)).toBeNull();
});

test('최고 기록과 개인 기록(PR) 판정', () => {
  const W = [wk('w1', '2026-11-10'), wk('w2', '2026-11-17'), wk('w3', '2026-11-24')];
  const s1 = st('w1', 'b', 1, 60, 5);
  const s2 = st('w2', 'b', 1, 62.5, 5);
  const s3 = st('w3', 'b', 1, 60, 5);
  const s4 = st('w3', 'b', 2, 65, 3);
  const all = [s1, s2, s3, s4];
  const b = bestOf(W, all, 'b');
  expect(b.heaviest).toMatchObject({ weight: 65, reps: 3, date: '2026-11-24' });
  expect(b.e1rm?.e1rm).toBe(epley(62.5, 5)); // 62.5×5 = 72.9 > 65×3 = 71.5
  expect(isPersonalBest(s1, W, all)).toBe(false); // 처음 기록은 PR 로 치지 않음
  expect(isPersonalBest(s2, W, all)).toBe(true);
  expect(isPersonalBest(s3, W, all)).toBe(false);
  expect(isPersonalBest(s4, W, all)).toBe(false);
  expect(isPersonalBest({ ...s2, warmup: 1 }, W, all)).toBe(false);
  expect(isPersonalBest(st('w3', 'bw', 1, 0, 12), W, all)).toBe(false);
});

test('종목 추이: 날짜별 최고 무게·1RM·볼륨, 최근 n번', () => {
  const W = [wk('w1', '2026-11-10'), wk('w2', '2026-11-17')];
  const sets = [st('w1', 'b', 1, 50, 10), st('w1', 'b', 2, 50, 8), st('w2', 'b', 1, 60, 5), st('w2', 'b', 2, 20, 10, { warmup: 1 })];
  const p = progression(W, sets, 'b');
  expect(p.map((x) => [x.date, x.top, x.volume, x.sets])).toEqual([['2026-11-10', 50, 900, 2], ['2026-11-17', 60, 300, 1]]);
  expect(progression(W, sets, 'b', 1).map((x) => x.date)).toEqual(['2026-11-17']);
});

test('이번 주 요약: 오늘 포함 7일, 운동한 날 수', () => {
  const W = [wk('w1', '2026-11-20'), wk('w2', '2026-11-24'), wk('w3', '2026-11-25'), wk('w4', '2026-12-02')];
  const sets = [st('w1', 'ex_bench_press', 1, 60, 8), st('w2', 'ex_bench_press', 1, 60, 8), st('w2', 'ex_squat', 1, 80, 5), st('w3', 'ex_deadlift', 1, 100, 5)];
  const exs = BUILTIN_EXERCISES.map((e) => ({ ...e, created_at: '' }));
  const w = weekSummary(W, sets, exs, '2026-11-26'); // 11/20 ~ 11/26
  expect(w.days).toBe(3);
  expect(w.sets).toBe(4);
  expect(w.volume).toBe(480 + 480 + 400 + 500);
  expect(w.muscles).toEqual({ chest: 2, legs: 1, back: 1 });
  expect(weekSummary(W, sets, exs, '2026-12-10').days).toBe(0);
});

test('세트 번호 다시 매기기, 최근 종목', () => {
  const a = st('w', 'b', 1, 1, 1), c = st('w', 'b', 3, 1, 1), d = st('w', 'b', 4, 1, 1);
  expect(renumber([d, a, c]).map((x) => [x.id, x.set_no])).toEqual([[a.id, 1], [c.id, 2], [d.id, 3]]);
  const W = [wk('w1', '2026-11-10'), wk('w2', '2026-11-17')];
  const ids = recentExerciseIds(W, [st('w1', 'x', 1, 1, 1), st('w2', 'y', 1, 1, 1), st('w2', 'x', 2, 1, 1), st('w1', 'z', 1, 1, 1)], 2);
  expect([...ids].sort()).toEqual(['x', 'y']); // 최근 운동일이 같은 x·y 가 z 보다 앞
  expect(recentExerciseIds(W, [st('w1', 'z', 1, 1, 1), st('w2', 'y', 1, 1, 1)], 5)).toEqual(['y', 'z']);
});
