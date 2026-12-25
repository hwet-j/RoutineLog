/**
 * 운동 기록 DB 계층을 진짜 SQLite(node:sqlite)로 검증한다: 스키마 제약, 내장 종목 채우기, 세트 추가/삭제/번호 정리, 빈 운동 정리, 백업 복원.
 * node:sqlite 가 없는 Node(22.5 미만)에서는 건너뛴다.
 */
import { makeBackup, parseBackup } from '../src/lib/backup';
import { SCHEMA_V1, SCHEMA_V3 } from '../src/db/schema';
import { BUILTIN_EXERCISES } from '../src/lib/workout';

let DatabaseSync: (new (path: string) => { exec(sql: string): void; prepare(sql: string): { all(...a: unknown[]): unknown[]; get(...a: unknown[]): unknown; run(...a: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint } } }) | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  DatabaseSync = require('node:sqlite').DatabaseSync;
} catch {
  DatabaseSync = null;
}
const d = DatabaseSync ? describe : describe.skip;

/** 앱의 Database 와 같은 메서드만 가진 얇은 어댑터 */
function open() {
  const raw = new DatabaseSync!(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  const norm = (p: unknown[]) => (p.length === 1 && Array.isArray(p[0]) ? (p[0] as unknown[]) : p).map((x) => (x === undefined ? null : typeof x === 'boolean' ? Number(x) : x));
  const db = {
    execAsync: async (sql: string) => raw.exec(sql),
    runAsync: async (sql: string, ...p: unknown[]) => { const r = raw.prepare(sql).run(...norm(p)); return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) }; },
    getAllAsync: async (sql: string, ...p: unknown[]) => raw.prepare(sql).all(...norm(p)),
    getFirstAsync: async (sql: string, ...p: unknown[]) => raw.prepare(sql).get(...norm(p)) ?? null,
    withTransactionAsync: async (fn: () => Promise<void>) => { raw.exec('BEGIN'); try { await fn(); raw.exec('COMMIT'); } catch (e) { raw.exec('ROLLBACK'); throw e; } },
    withExclusiveTransactionAsync: async (fn: (tx: unknown) => Promise<void>) => { raw.exec('BEGIN'); try { await fn(db); raw.exec('COMMIT'); } catch (e) { raw.exec('ROLLBACK'); throw e; } },
  };
  raw.exec(SCHEMA_V1);
  raw.exec(SCHEMA_V3);
  return { db: db as never, raw };
}

d('운동 DB', () => {
  // 지연 import: node:sqlite 가 없으면 건너뛰므로 describe 안에서만 불러온다
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const repo = () => require('../src/db/workoutRepo') as typeof import('../src/db/workoutRepo');

  test('내장 종목 채우기: 처음 한 번 채우고, 다시 해도 중복되지 않고, 직접 만든 종목은 건드리지 않는다', async () => {
    const { db } = open();
    const r = repo();
    await r.seedExercises(db);
    await r.seedExercises(db);
    const all = (await (db as { getAllAsync(s: string): Promise<{ id: string }[]> }).getAllAsync('SELECT id FROM exercises')).map((x) => x.id);
    expect(all.length).toBe(BUILTIN_EXERCISES.length);
    const mine = await r.addExercise(db, { name: '내 운동', equip: 'dumbbell', muscle: 'arms' });
    await r.seedExercises(db);
    expect(mine).toMatch(/^ex_u_/);
    const data = await r.loadWorkoutData(db, '2026-11-30');
    expect(data.exercises.some((e) => e.id === mine && e.builtin === 0)).toBe(true);
    expect(data.exercises.find((e) => e.id === 'ex_bench_press')).toMatchObject({ name: '벤치프레스', builtin: 1 });
  });

  test('세트 추가: 하루 한 운동에 종목별 세트 번호가 이어지고, 삭제하면 번호를 다시 매기며, 비면 운동도 지운다', async () => {
    const { db } = open();
    const r = repo();
    await r.seedExercises(db);
    const w1 = await r.ensureWorkout(db, '2026-11-30');
    expect(await r.ensureWorkout(db, '2026-11-30')).toBe(w1); // 하루 하나
    const a = await r.addSet(db, { workoutId: w1, exerciseId: 'ex_bench_press', weight: 60, reps: 8 });
    const b = await r.addSet(db, { workoutId: w1, exerciseId: 'ex_bench_press', weight: 60, reps: 7 });
    await r.addSet(db, { workoutId: w1, exerciseId: 'ex_deadlift', weight: 100, reps: 5 });
    await r.addSet(db, { workoutId: w1, exerciseId: 'ex_bench_press', weight: 40, reps: 10, warmup: true });
    let data = await r.loadWorkoutData(db, '2026-11-30');
    expect(data.sets.filter((s) => s.exercise_id === 'ex_bench_press').map((s) => s.set_no).sort()).toEqual([1, 2, 3]);
    expect(data.sets.find((s) => s.exercise_id === 'ex_deadlift')?.set_no).toBe(1);
    expect(data.sets.find((s) => s.weight === 40)?.warmup).toBe(1);
    await r.deleteSet(db, a);
    data = await r.loadWorkoutData(db, '2026-11-30');
    expect(data.sets.filter((s) => s.exercise_id === 'ex_bench_press').map((s) => s.set_no).sort()).toEqual([1, 2]);
    await r.updateSet(db, b, { weight: 62.5, reps: 6 });
    expect((await r.loadWorkoutData(db, '2026-11-30')).sets.find((s) => s.id === b)).toMatchObject({ weight: 62.5, reps: 6 });
    await r.removeExerciseFromWorkout(db, w1, 'ex_bench_press');
    expect((await r.loadWorkoutData(db, '2026-11-30')).sets.map((s) => s.exercise_id)).toEqual(['ex_deadlift']);
    await r.deleteSet(db, (await r.loadWorkoutData(db, '2026-11-30')).sets[0].id);
    expect((await r.loadWorkoutData(db, '2026-11-30')).workouts).toEqual([]); // 세트도 메모도 없으면 운동도 사라짐
  });

  test('메모가 있는 운동은 세트를 다 지워도 남는다', async () => {
    const { db } = open();
    const r = repo();
    await r.seedExercises(db);
    const w = await r.ensureWorkout(db, '2026-11-29');
    await r.setWorkoutNote(db, w, { note: '컨디션 좋음' });
    const s = await r.addSet(db, { workoutId: w, exerciseId: 'ex_squat', weight: 80, reps: 5 });
    await r.deleteSet(db, s);
    expect((await r.loadWorkoutData(db, '2026-11-30')).workouts[0]).toMatchObject({ date: '2026-11-29', note: '컨디션 좋음' });
  });

  test('스키마 제약: 알 수 없는 기구·부위, 없는 종목, 같은 날짜 운동 중복은 거부', async () => {
    const { db, raw } = open();
    const r = repo();
    await r.seedExercises(db);
    expect(() => raw.prepare("INSERT INTO exercises(id,name,equip,muscle,created_at) VALUES('x','x','laser','chest','t')").run()).toThrow();
    expect(() => raw.prepare("INSERT INTO exercises(id,name,equip,muscle,created_at) VALUES('y','y','barbell','neck','t')").run()).toThrow();
    const w = await r.ensureWorkout(db, '2026-11-30');
    expect(() => raw.prepare("INSERT INTO workout_sets(id,workout_id,exercise_id,set_no,weight,reps,done_at) VALUES('s','" + w + "','ex_없음',1,1,1,'t')").run()).toThrow();
    expect(() => raw.prepare("INSERT INTO workouts(id,date,created_at) VALUES('dup','2026-11-30','t')").run()).toThrow();
  });

  test('날짜 바꾸기: 빈 날짜로는 그대로 옮기고, 기록 있는 날짜로는 세트·메모를 합쳐 번호를 다시 매긴다', async () => {
    const { db, raw } = open();
    const r = repo();
    await r.seedExercises(db);
    const a = await r.ensureWorkout(db, '2026-11-20');
    await r.addSet(db, { workoutId: a, exerciseId: 'ex_squat', weight: 80, reps: 5 });
    await r.setWorkoutNote(db, a, { note: '가' });
    expect(await r.moveWorkout(db, a, '2026-11-21')).toBe(a);
    expect(raw.prepare('SELECT date FROM workouts WHERE id = ?').get(a)).toEqual({ date: '2026-11-21' });
    const b = await r.ensureWorkout(db, '2026-11-22');
    await r.addSet(db, { workoutId: b, exerciseId: 'ex_squat', weight: 90, reps: 3 });
    await r.setWorkoutNote(db, b, { note: '나' });
    expect(await r.moveWorkout(db, a, '2026-11-22')).toBe(b);
    expect(raw.prepare('SELECT COUNT(*) AS n FROM workouts').get()).toEqual({ n: 1 });
    expect(raw.prepare('SELECT set_no FROM workout_sets ORDER BY set_no').all()).toEqual([{ set_no: 1 }, { set_no: 2 }]);
    expect(raw.prepare('SELECT note FROM workouts').get()).toEqual({ note: '나\n가' });
  });

  test('운동 삭제는 세트도 함께 지운다', async () => {
    const { db, raw } = open();
    const r = repo();
    await r.seedExercises(db);
    const w = await r.ensureWorkout(db, '2026-11-28');
    await r.addSet(db, { workoutId: w, exerciseId: 'ex_squat', weight: 80, reps: 5 });
    await r.deleteWorkout(db, w);
    expect(raw.prepare('SELECT COUNT(*) AS n FROM workout_sets').get()).toEqual({ n: 0 });
  });

  test('백업 왕복: 만들고 → 검증 → 지우고 → 복원하면 같은 기록이 돌아온다 (직접 만든 종목 포함)', async () => {
    const { db } = open();
    const r = repo();
    await r.seedExercises(db);
    const mine = await r.addExercise(db, { name: '내 운동', equip: 'cable', muscle: 'back' });
    const w = await r.ensureWorkout(db, '2026-11-27');
    await r.addSet(db, { workoutId: w, exerciseId: 'ex_bench_press', weight: 60, reps: 8 });
    await r.addSet(db, { workoutId: w, exerciseId: mine, weight: 30, reps: 12 });
    const part = await r.allWorkoutData(db);
    expect(part.exercises.map((e) => e.id)).toEqual([mine]); // 내장 종목은 백업에 넣지 않는다
    const text = JSON.stringify(makeBackup({ routines: [], times: [], logs: [] }, new Date(2026, 10, 30), part));
    const parsed = parseBackup(text);
    expect(parsed.version).toBe(2);
    expect(parsed.workoutSets).toHaveLength(2);
    await r.wipeWorkouts(db as never);
    expect((await r.allWorkoutData(db)).sets).toEqual([]);
    await r.restoreWorkoutData(db as never, { exercises: parsed.exercises, workouts: parsed.workouts, sets: parsed.workoutSets });
    const back = await r.loadWorkoutData(db, '2026-11-30');
    expect(back.sets.map((s) => [s.exercise_id, s.weight, s.reps]).sort()).toEqual([['ex_bench_press', 60, 8], [mine, 30, 12]].sort());
    expect(back.exercises.some((e) => e.id === mine)).toBe(true);
  });
});

d('루틴 삭제 되돌리기', () => {
  test('400일보다 오래된 기록까지 원래 id 로 모두 돌아온다', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const r = require('../src/db/repo') as typeof import('../src/db/repo');
    const { db } = open();
    const base = { name: '비타민', kind: 'supplement', detail: null, color: null, icon: null, schedule: 'daily', weekdays: 127, interval_days: null, weekly_count: null, start_date: '2024-01-01', end_date: null, daily_target: 1, unit: null, reminder: 1, nag_minutes: null, notify_style: null } as never;
    const id = await r.insertRoutine(db, base, [{ time: '08:00', label: '아침' }]);
    for (const date of ['2024-02-01', '2026-11-01']) await r.upsertLog(db, { routine_id: id, date, slot: '08:00', status: 'done' });
    const before = await r.loadAll(db, '2026-12-01');
    const logs = await r.listRoutineLogs(db, id);
    await r.deleteRoutine(db, id);
    await r.restoreRoutine(db, before.routines[0], before.times, logs);
    const after = await r.loadAll(db, '2026-12-01');
    expect(after.routines).toEqual(before.routines);
    expect(after.times.map((t) => [t.routine_id, t.time, t.label])).toEqual([[id, '08:00', '아침']]);
    expect((await r.listRoutineLogs(db, id)).map((l) => l.date).sort()).toEqual(['2024-02-01', '2026-11-01']);
  });
  test('예전 방식(새 id 로 만든 뒤 id 바꾸기)은 외래키 오류로 실패한다', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const r = require('../src/db/repo') as typeof import('../src/db/repo');
    const { db, raw } = open();
    const id = await r.insertRoutine(db, { name: 'x', kind: 'supplement', schedule: 'daily', weekdays: 127, start_date: '2024-01-01', daily_target: 1, reminder: 1 } as never, [{ time: '08:00', label: null }]);
    expect(() => raw.prepare('UPDATE routines SET id = ? WHERE id = ?').run('r_old', id)).toThrow(/FOREIGN KEY/);
  });
});
