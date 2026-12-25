import type { Database as SQLiteDatabase } from './native';

import { addDays } from '../lib/dates';
import { uid } from '../lib/id';
import { BUILTIN_EXERCISES, renumber, type Equip, type Exercise, type Metric, type Muscle, type Workout, type WorkoutSet } from '../lib/workout';

export interface WorkoutData { exercises: Exercise[]; workouts: Workout[]; sets: WorkoutSet[] }

/** 내장 종목 채우기 (이미 있으면 그대로 둔다) */
export async function seedExercises(db: SQLiteDatabase, now: Date = new Date()) {
  const have = await db.getAllAsync<{ id: string }>("SELECT id FROM exercises WHERE builtin = 1");
  const ids = new Set(have.map((r) => r.id));
  const missing = BUILTIN_EXERCISES.filter((e) => !ids.has(e.id));
  if (!missing.length) return;
  await db.withTransactionAsync(async () => {
    for (const e of missing) {
      await db.runAsync('INSERT OR IGNORE INTO exercises(id, name, equip, muscle, metric, builtin, archived, created_at) VALUES(?,?,?,?,?,1,0,?)', e.id, e.name, e.equip, e.muscle, e.metric, now.toISOString());
    }
  });
}

/** 화면이 쓰는 운동 데이터: 종목 전체 + 최근 400일의 운동과 세트 */
export async function loadWorkoutData(db: SQLiteDatabase, today: string): Promise<WorkoutData> {
  const since = addDays(today, -400);
  const [exercises, workouts, sets] = await Promise.all([
    db.getAllAsync<Exercise>('SELECT * FROM exercises ORDER BY builtin DESC, name'),
    db.getAllAsync<Workout>('SELECT * FROM workouts WHERE date >= ? ORDER BY date DESC', since),
    db.getAllAsync<WorkoutSet>('SELECT s.* FROM workout_sets s JOIN workouts w ON w.id = s.workout_id WHERE w.date >= ? ORDER BY w.date, s.done_at, s.set_no', since),
  ]);
  return { exercises, workouts, sets };
}

/** 백업용: 전체 기간 */
export async function allWorkoutData(db: SQLiteDatabase): Promise<WorkoutData> {
  const [exercises, workouts, sets] = await Promise.all([
    db.getAllAsync<Exercise>('SELECT * FROM exercises WHERE builtin = 0 ORDER BY name'),
    db.getAllAsync<Workout>('SELECT * FROM workouts ORDER BY date'),
    db.getAllAsync<WorkoutSet>('SELECT * FROM workout_sets ORDER BY done_at, set_no'),
  ]);
  return { exercises, workouts, sets };
}

/** 그 날짜의 운동(하루 하나)을 돌려주고, 없으면 만든다 */
export async function ensureWorkout(db: SQLiteDatabase, date: string, now: Date = new Date()): Promise<string> {
  const r = await db.getFirstAsync<{ id: string }>('SELECT id FROM workouts WHERE date = ?', date);
  if (r) return r.id;
  const id = uid('w');
  await db.runAsync('INSERT INTO workouts(id, date, title, note, created_at) VALUES(?,?,NULL,NULL,?)', id, date, now.toISOString());
  return id;
}

export interface SetInput { workoutId: string; exerciseId: string; weight: number; reps: number; warmup?: boolean; note?: string | null }

export async function addSet(db: SQLiteDatabase, s: SetInput, now: Date = new Date()): Promise<string> {
  const id = uid('ws');
  await db.withTransactionAsync(async () => {
    const m = await db.getFirstAsync<{ n: number | null }>('SELECT MAX(set_no) AS n FROM workout_sets WHERE workout_id = ? AND exercise_id = ?', s.workoutId, s.exerciseId);
    await db.runAsync(
      'INSERT INTO workout_sets(id, workout_id, exercise_id, set_no, weight, reps, warmup, note, done_at) VALUES(?,?,?,?,?,?,?,?,?)',
      id, s.workoutId, s.exerciseId, (m?.n ?? 0) + 1, s.weight, s.reps, s.warmup ? 1 : 0, s.note ?? null, now.toISOString(),
    );
  });
  return id;
}

export async function updateSet(db: SQLiteDatabase, id: string, p: Partial<Pick<WorkoutSet, 'weight' | 'reps' | 'warmup' | 'note'>>) {
  const cols: string[] = [];
  const args: unknown[] = [];
  for (const k of ['weight', 'reps', 'warmup', 'note'] as const) {
    if (p[k] !== undefined) { cols.push(`${k} = ?`); args.push(p[k]); }
  }
  if (cols.length) await db.runAsync(`UPDATE workout_sets SET ${cols.join(', ')} WHERE id = ?`, ...args, id);
}

async function afterRemoval(db: SQLiteDatabase, workoutId: string, exerciseId: string | null) {
  if (exerciseId) {
    const left = await db.getAllAsync<WorkoutSet>('SELECT * FROM workout_sets WHERE workout_id = ? AND exercise_id = ?', workoutId, exerciseId);
    for (const r of renumber(left)) await db.runAsync('UPDATE workout_sets SET set_no = ? WHERE id = ?', r.set_no, r.id);
  }
  // 세트도 메모도 없는 빈 운동은 지운다
  await db.runAsync('DELETE FROM workouts WHERE id = ? AND note IS NULL AND title IS NULL AND NOT EXISTS (SELECT 1 FROM workout_sets WHERE workout_id = ?)', workoutId, workoutId);
}

export async function deleteSet(db: SQLiteDatabase, id: string) {
  const s = await db.getFirstAsync<{ workout_id: string; exercise_id: string }>('SELECT workout_id, exercise_id FROM workout_sets WHERE id = ?', id);
  if (!s) return;
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM workout_sets WHERE id = ?', id);
    await afterRemoval(db, s.workout_id, s.exercise_id);
  });
}

export async function removeExerciseFromWorkout(db: SQLiteDatabase, workoutId: string, exerciseId: string) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM workout_sets WHERE workout_id = ? AND exercise_id = ?', workoutId, exerciseId);
    await afterRemoval(db, workoutId, null);
  });
}

export async function deleteWorkout(db: SQLiteDatabase, id: string) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM workout_sets WHERE workout_id = ?', id);
    await db.runAsync('DELETE FROM workouts WHERE id = ?', id);
  });
}

/**
 * 운동 기록의 날짜를 바꾼다 (하루 하나라서, 옮길 날짜에 이미 기록이 있으면 세트·메모를 그 기록에 합친다).
 * 돌려주는 값은 날짜를 바꾼 뒤의 운동 id.
 */
export async function moveWorkout(db: SQLiteDatabase, id: string, newDate: string): Promise<string> {
  let result = id;
  await db.withTransactionAsync(async () => {
    const src = await db.getFirstAsync<{ id: string; date: string; title: string | null; note: string | null }>('SELECT id, date, title, note FROM workouts WHERE id = ?', id);
    if (!src || src.date === newDate) return;
    const dst = await db.getFirstAsync<{ id: string; title: string | null; note: string | null }>('SELECT id, title, note FROM workouts WHERE date = ?', newDate);
    if (!dst) {
      await db.runAsync('UPDATE workouts SET date = ? WHERE id = ?', newDate, id);
      return;
    }
    await db.runAsync('UPDATE workout_sets SET workout_id = ? WHERE workout_id = ?', dst.id, src.id);
    const merged = await db.getAllAsync<WorkoutSet>('SELECT * FROM workout_sets WHERE workout_id = ?', dst.id);
    const byEx = new Map<string, WorkoutSet[]>();
    for (const m of merged) byEx.set(m.exercise_id, [...(byEx.get(m.exercise_id) ?? []), m]);
    for (const list of byEx.values()) for (const r of renumber(list)) await db.runAsync('UPDATE workout_sets SET set_no = ? WHERE id = ?', r.set_no, r.id);
    const note = [dst.note, src.note].filter(Boolean).join('\n') || null;
    await db.runAsync('UPDATE workouts SET note = ?, title = ? WHERE id = ?', note, dst.title ?? src.title, dst.id);
    await db.runAsync('DELETE FROM workouts WHERE id = ?', src.id);
    result = dst.id;
  });
  return result;
}

export async function setWorkoutNote(db: SQLiteDatabase, id: string, p: { title?: string | null; note?: string | null }) {
  if (p.title !== undefined) await db.runAsync('UPDATE workouts SET title = ? WHERE id = ?', p.title || null, id);
  if (p.note !== undefined) await db.runAsync('UPDATE workouts SET note = ? WHERE id = ?', p.note || null, id);
}

export async function addExercise(db: SQLiteDatabase, e: { name: string; equip: Equip; muscle: Muscle; metric?: Metric }, now: Date = new Date()): Promise<string> {
  const id = uid('ex_u');
  await db.runAsync('INSERT INTO exercises(id, name, equip, muscle, metric, builtin, archived, created_at) VALUES(?,?,?,?,?,0,0,?)', id, e.name.trim(), e.equip, e.muscle, e.metric ?? 'reps', now.toISOString());
  return id;
}

/** 직접 만든 종목만 보관/복구 (내장 종목은 건드리지 않는다). 기록이 있는 종목은 지우지 않고 보관한다 */
export async function archiveExercise(db: SQLiteDatabase, id: string, archived: boolean) {
  await db.runAsync('UPDATE exercises SET archived = ? WHERE id = ? AND builtin = 0', archived ? 1 : 0, id);
}

/** 백업 복원의 운동 부분 (호출하는 쪽의 트랜잭션 안에서 쓴다) */
export async function restoreWorkoutData(tx: SQLiteDatabase, d: Partial<WorkoutData>) {
  await tx.runAsync('DELETE FROM workout_sets');
  await tx.runAsync('DELETE FROM workouts');
  await tx.runAsync('DELETE FROM exercises WHERE builtin = 0');
  for (const e of d.exercises ?? []) {
    await tx.runAsync('INSERT OR REPLACE INTO exercises(id, name, equip, muscle, metric, builtin, archived, created_at) VALUES(?,?,?,?,?,0,?,?)', e.id, e.name, e.equip, e.muscle, e.metric, e.archived, e.created_at);
  }
  for (const w of d.workouts ?? []) await tx.runAsync('INSERT INTO workouts(id, date, title, note, created_at) VALUES(?,?,?,?,?)', w.id, w.date, w.title, w.note, w.created_at);
  for (const s of d.sets ?? []) {
    await tx.runAsync('INSERT INTO workout_sets(id, workout_id, exercise_id, set_no, weight, reps, warmup, note, done_at) VALUES(?,?,?,?,?,?,?,?,?)', s.id, s.workout_id, s.exercise_id, s.set_no, s.weight, s.reps, s.warmup, s.note, s.done_at);
  }
}

export async function wipeWorkouts(tx: SQLiteDatabase) {
  await tx.runAsync('DELETE FROM workout_sets');
  await tx.runAsync('DELETE FROM workouts');
  await tx.runAsync('DELETE FROM exercises WHERE builtin = 0');
}
