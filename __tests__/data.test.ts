import { makeBackup, parseBackup } from '../src/lib/backup';
import { cell, logsCsv } from '../src/lib/csv';
import { matchByName, norm } from '../src/lib/match';
import { log, routine, time } from './helpers';

test('이름 매칭: id → 완전일치 → 유일한 부분일치 → 모호함', () => {
  const list = [{ id: 'a', name: '비타민 D' }, { id: 'b', name: '비타민 C' }, { id: 'c', name: '오메가3' }];
  expect(matchByName(list, 'b')).toMatchObject({ kind: 'ok', item: { id: 'b' } });
  expect(matchByName(list, '비타민d')).toMatchObject({ kind: 'ok', item: { id: 'a' } });
  expect(matchByName(list, ' 오메가 ')).toMatchObject({ kind: 'ok', item: { id: 'c' } });
  const amb = matchByName(list, '비타민');
  expect(amb.kind).toBe('ambiguous');
  expect(matchByName(list, '없음').kind).toBe('none');
  expect(matchByName(list, '  ').kind).toBe('none');
  expect(norm(' A b ')).toBe('ab');
});

test('CSV 셀: 이스케이프와 수식 주입 방지', () => {
  expect(cell('a,b')).toBe('"a,b"');
  expect(cell('say "hi"')).toBe('"say ""hi"""');
  expect(cell('줄\n바꿈')).toBe('"줄\n바꿈"');
  expect(cell('=SUM(A1)')).toBe("'=SUM(A1)");
  expect(cell('-1+2')).toBe("'-1+2");
  expect(cell(-5)).toBe('-5');
  expect(cell(null)).toBe('');
});

test('CSV: BOM, 헤더, 정렬, 삭제된 루틴', () => {
  const r = routine({ unit: 'km', kind: 'habit', name: '러닝' });
  const csv = logsCsv([r], [log({ date: '2026-11-27', value: 5, note: '한강, 저녁' }), log({ date: '2026-11-26', routine_id: 'gone', status: 'skipped' })]);
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  const lines = csv.trim().split('\r\n');
  expect(lines[0]).toContain('날짜');
  expect(lines[1]).toContain('(삭제된 루틴)');
  expect(lines[1]).toContain('건너뜀');
  expect(lines[2]).toContain('러닝');
  expect(lines[2]).toContain('"한강, 저녁"');
  expect(lines[2]).toContain('km');
});

const snap = () => ({ routines: [routine({ kind: 'medication' })], times: [time('08:00')], logs: [log({ date: '2026-11-27', slot: '08:00', source_ref: 'req1' })] });

test('백업 왕복', () => {
  const b = makeBackup(snap(), new Date(2026, 10, 27));
  const back = parseBackup(JSON.stringify(b));
  expect(back.routines).toEqual(b.routines);
  expect(back.times).toEqual(b.times);
  expect(back.logs).toEqual(b.logs);
});

test('백업 검증: 깨진 JSON, 다른 앱, 새 버전, 외래키, 중복, 값 오류', () => {
  const ok = JSON.parse(JSON.stringify(makeBackup(snap())));
  const bad = (mut: (b: any) => void) => { const b = JSON.parse(JSON.stringify(ok)); mut(b); return () => parseBackup(JSON.stringify(b)); };
  expect(() => parseBackup('{oops')).toThrow(/JSON/);
  expect(bad((b) => { b.app = 'other'; })).toThrow(/백업 파일이 아니/);
  expect(bad((b) => { b.version = 99; })).toThrow(/새로운 버전/);
  expect(bad((b) => { b.logs[0].routine_id = 'nope'; })).toThrow(/존재하지 않는 루틴/);
  expect(bad((b) => { b.times[0].routine_id = 'nope'; })).toThrow(/존재하지 않는 루틴/);
  expect(bad((b) => { b.routines.push(b.routines[0]); })).toThrow(/중복/);
  expect(bad((b) => { b.logs[0].date = '2026-02-30'; })).toThrow(/날짜/);
  expect(bad((b) => { b.logs[0].status = 'maybe'; })).toThrow(/상태/);
  expect(bad((b) => { b.times[0].time = '25:00'; })).toThrow(/시각/);
  expect(bad((b) => { b.routines[0].kind = 'game'; })).toThrow(/종류/);
  expect(bad((b) => { b.routines[0].notify_style = 'loud'; })).toThrow(/알림 방식/);
  expect(bad((b) => { b.logs.push({ ...b.logs[0], id: 'other', source_ref: 'req2' }); })).toThrow(/중복/);
  expect(bad((b) => { b.logs.push({ ...b.logs[0], id: 'other2', slot: null, source_ref: 'req1' }); })).toThrow(/중복/);
  expect(bad((b) => { b.routines[0].weekdays = 999; })).toThrow(/요일/);
});

test('백업: 기본값 보정(옛 필드 누락)', () => {
  const b = JSON.parse(JSON.stringify(makeBackup(snap())));
  delete b.routines[0].notify_style;
  delete b.routines[0].nag_minutes;
  delete b.logs[0].source;
  const back = parseBackup(JSON.stringify(b));
  expect(back.routines[0].notify_style).toBeNull();
  expect(back.logs[0].source).toBe('app');
});

describe('운동 기록 백업 (v2)', () => {
  const part = () => ({
    exercises: [{ id: 'ex_u_1', name: '내 운동', equip: 'cable', muscle: 'back', metric: 'reps', builtin: 0, archived: 0, created_at: '2026-11-01T00:00:00Z' }],
    workouts: [{ id: 'w1', date: '2026-11-27', title: null, note: '좋음', created_at: '2026-11-27T09:00:00Z' }],
    sets: [
      { id: 's1', workout_id: 'w1', exercise_id: 'ex_bench_press', set_no: 1, weight: 60, reps: 8, warmup: 0, note: null, done_at: '2026-11-27T09:10:00Z' },
      { id: 's2', workout_id: 'w1', exercise_id: 'ex_u_1', set_no: 1, weight: 30, reps: 12, warmup: 1, note: null, done_at: '2026-11-27T09:20:00Z' },
    ],
  });
  const json = (mut?: (b: any) => void) => {
    const b = JSON.parse(JSON.stringify(makeBackup({ routines: [], times: [], logs: [] }, new Date(2026, 10, 27), part() as never)));
    mut?.(b);
    return JSON.stringify(b);
  };

  test('왕복: 운동·세트·직접 만든 종목이 그대로', () => {
    const b = parseBackup(json());
    expect(b.version).toBe(2);
    expect(b.workouts).toHaveLength(1);
    expect(b.workoutSets?.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(b.exercises?.[0]).toMatchObject({ id: 'ex_u_1', builtin: 0 });
  });

  test('예전(v1) 백업과 운동이 없는 백업은 운동 부분이 없어서, 복원해도 운동 기록을 건드리지 않는다', () => {
    const old = JSON.parse(json());
    delete old.workouts; delete old.exercises; delete old.workoutSets; old.version = 1;
    const b = parseBackup(JSON.stringify(old));
    expect(b.workouts).toBeUndefined();
  });

  test.each([
    ['없는 운동의 세트', (b: any) => { b.workoutSets[0].workout_id = 'zzz'; }],
    ['없는 직접 종목의 세트', (b: any) => { b.workoutSets[1].exercise_id = 'ex_u_999'; }],
    ['잘못된 내장 종목 id', (b: any) => { b.workoutSets[0].exercise_id = 'Bad Id!'; }],
    ['음수 무게', (b: any) => { b.workoutSets[0].weight = -1; }],
    ['횟수 0', (b: any) => { b.workoutSets[0].reps = 0; }],
    ['같은 날짜 운동 중복', (b: any) => { b.workouts.push({ ...b.workouts[0], id: 'w2' }); }],
    ['세트 id 중복', (b: any) => { b.workoutSets[1].id = 's1'; }],
    ['잘못된 기구', (b: any) => { b.exercises[0].equip = 'laser'; }],
    ['날짜 형식 오류', (b: any) => { b.workouts[0].date = '2026/11/27'; }],
    ['운동이 배열이 아님', (b: any) => { b.workouts = 'x'; }],
  ])('잘못된 운동 백업은 거부: %s', (_name, mut) => {
    expect(() => parseBackup(json(mut))).toThrow();
  });

  test('더 새로운 버전의 백업은 거부', () => {
    expect(() => parseBackup(json((b) => { b.version = 3; }))).toThrow(/업데이트/);
  });
});
