/** 운동(헬스) 기록의 순수 로직: 종목 목록, 세트 계산, 이전 기록 불러오기, 최고 기록, 요약. 네이티브·DB 의존 없음. */
import { addDays } from './dates';

export type Equip = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'other';
export type Muscle = 'chest' | 'back' | 'shoulder' | 'legs' | 'arms' | 'core';
export type Metric = 'reps' | 'seconds';

export interface Exercise {
  id: string;
  name: string;
  equip: Equip;
  muscle: Muscle;
  /** reps: 횟수, seconds: 버티는 시간(초, 플랭크 등) */
  metric: Metric;
  builtin: 0 | 1;
  archived: 0 | 1;
  created_at: string;
}
export interface Workout {
  id: string;
  date: string;
  title: string | null;
  note: string | null;
  created_at: string;
}
export interface WorkoutSet {
  id: string;
  workout_id: string;
  exercise_id: string;
  set_no: number;
  /** kg. 맨몸 운동은 0(또는 가중 무게) */
  weight: number;
  reps: number;
  warmup: 0 | 1;
  note: string | null;
  done_at: string;
}

export const EQUIP_LABEL: Record<Equip, string> = { barbell: '바벨', dumbbell: '덤벨', machine: '머신', cable: '케이블', bodyweight: '맨몸', other: '기타' };
/** 프리웨이트(바벨·덤벨)와 기구(머신·케이블)를 구분해 보여 주기 위한 묶음 */
export const EQUIP_GROUP: Record<Equip, '프리웨이트' | '기구' | '맨몸·기타'> = { barbell: '프리웨이트', dumbbell: '프리웨이트', machine: '기구', cable: '기구', bodyweight: '맨몸·기타', other: '맨몸·기타' };
export const MUSCLE_LABEL: Record<Muscle, string> = { chest: '가슴', back: '등', shoulder: '어깨', legs: '하체', arms: '팔', core: '코어' };
export const MUSCLES: Muscle[] = ['chest', 'back', 'shoulder', 'legs', 'arms', 'core'];
export const EQUIPS: Equip[] = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other'];

type Seed = [slug: string, name: string, equip: Equip, muscle: Muscle, metric?: Metric];
const SEEDS: Seed[] = [
  // 가슴
  ['bench_press', '벤치프레스', 'barbell', 'chest'], ['incline_bench_press', '인클라인 벤치프레스', 'barbell', 'chest'], ['decline_bench_press', '디클라인 벤치프레스', 'barbell', 'chest'],
  ['db_bench_press', '덤벨 벤치프레스', 'dumbbell', 'chest'], ['incline_db_press', '인클라인 덤벨프레스', 'dumbbell', 'chest'], ['db_fly', '덤벨 플라이', 'dumbbell', 'chest'],
  ['chest_press_machine', '체스트프레스 머신', 'machine', 'chest'], ['pec_deck', '펙덱 플라이', 'machine', 'chest'], ['cable_crossover', '케이블 크로스오버', 'cable', 'chest'],
  ['push_up', '푸시업', 'bodyweight', 'chest'], ['chest_dip', '딥스 (가슴)', 'bodyweight', 'chest'],
  // 등
  ['deadlift', '데드리프트', 'barbell', 'back'], ['barbell_row', '바벨 로우', 'barbell', 'back'], ['pendlay_row', '펜들레이 로우', 'barbell', 'back'], ['db_row', '덤벨 로우', 'dumbbell', 'back'],
  ['lat_pulldown', '랫풀다운', 'cable', 'back'], ['seated_cable_row', '시티드 케이블 로우', 'cable', 'back'], ['t_bar_row', '티바 로우', 'machine', 'back'], ['machine_row', '머신 로우', 'machine', 'back'],
  ['pull_up', '풀업', 'bodyweight', 'back'], ['chin_up', '친업', 'bodyweight', 'back'], ['straight_arm_pulldown', '스트레이트암 풀다운', 'cable', 'back'], ['back_extension', '백 익스텐션', 'bodyweight', 'back'],
  // 어깨
  ['overhead_press', '오버헤드프레스', 'barbell', 'shoulder'], ['db_shoulder_press', '덤벨 숄더프레스', 'dumbbell', 'shoulder'], ['shoulder_press_machine', '숄더프레스 머신', 'machine', 'shoulder'],
  ['side_lateral_raise', '사이드 레터럴 레이즈', 'dumbbell', 'shoulder'], ['front_raise', '프런트 레이즈', 'dumbbell', 'shoulder'], ['rear_delt_fly', '리어델트 플라이', 'machine', 'shoulder'],
  ['face_pull', '페이스풀', 'cable', 'shoulder'], ['upright_row', '업라이트 로우', 'barbell', 'shoulder'], ['shrug', '슈러그', 'dumbbell', 'shoulder'],
  // 하체
  ['squat', '스쿼트', 'barbell', 'legs'], ['front_squat', '프런트 스쿼트', 'barbell', 'legs'], ['goblet_squat', '고블릿 스쿼트', 'dumbbell', 'legs'], ['leg_press', '레그프레스', 'machine', 'legs'],
  ['hack_squat', '핵 스쿼트', 'machine', 'legs'], ['leg_extension', '레그 익스텐션', 'machine', 'legs'], ['leg_curl', '레그 컬', 'machine', 'legs'], ['romanian_deadlift', '루마니안 데드리프트', 'barbell', 'legs'],
  ['lunge', '런지', 'dumbbell', 'legs'], ['bulgarian_split_squat', '불가리안 스플릿 스쿼트', 'dumbbell', 'legs'], ['hip_thrust', '힙 쓰러스트', 'barbell', 'legs'],
  ['calf_raise', '카프 레이즈', 'machine', 'legs'], ['hip_abduction', '힙 어브덕션', 'machine', 'legs'],
  // 팔
  ['barbell_curl', '바벨 컬', 'barbell', 'arms'], ['db_curl', '덤벨 컬', 'dumbbell', 'arms'], ['hammer_curl', '해머 컬', 'dumbbell', 'arms'], ['cable_curl', '케이블 컬', 'cable', 'arms'], ['preacher_curl', '프리처 컬', 'machine', 'arms'],
  ['triceps_pushdown', '트라이셉스 푸시다운', 'cable', 'arms'], ['skull_crusher', '스컬 크러셔', 'barbell', 'arms'], ['overhead_triceps_ext', '오버헤드 트라이셉스 익스텐션', 'dumbbell', 'arms'],
  ['close_grip_bench', '클로즈그립 벤치프레스', 'barbell', 'arms'], ['tricep_dip', '딥스 (삼두)', 'bodyweight', 'arms'],
  // 코어
  ['plank', '플랭크', 'bodyweight', 'core', 'seconds'], ['crunch', '크런치', 'bodyweight', 'core'], ['leg_raise', '레그 레이즈', 'bodyweight', 'core'], ['hanging_leg_raise', '행잉 레그 레이즈', 'bodyweight', 'core'],
  ['cable_crunch', '케이블 크런치', 'cable', 'core'], ['ab_wheel', '앱 롤아웃', 'other', 'core'], ['russian_twist', '러시안 트위스트', 'bodyweight', 'core'],
];

/** 내장 종목. id 는 고정(`ex_<slug>`)이라 앱을 다시 설치하거나 백업을 복원해도 기록이 같은 종목에 이어진다 */
export const BUILTIN_EXERCISES: Omit<Exercise, 'created_at'>[] = SEEDS.map(([slug, name, equip, muscle, metric]) => ({
  id: `ex_${slug}`, name, equip, muscle, metric: metric ?? 'reps', builtin: 1, archived: 0,
}));

const normName = (s: string) => s.replace(/\s+/g, '').toLowerCase();

/** 이름·부위·기구로 종목 찾기. 공백 무시, 이름 부분 일치 */
export function searchExercises(list: Exercise[], q: { text?: string; muscle?: Muscle | null; equip?: Equip | null }): Exercise[] {
  const t = normName(q.text ?? '');
  return list
    .filter((e) => !e.archived && (!q.muscle || e.muscle === q.muscle) && (!q.equip || e.equip === q.equip) && (!t || normName(e.name).includes(t)))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

/** 새 종목 이름 검증: 비었거나 너무 길거나 이미 있으면 오류 문장 */
export function validateExerciseName(name: string, list: Exercise[]): string | null {
  const n = name.trim();
  if (!n) return '종목 이름을 입력해 주세요';
  if (n.length > 40) return '이름은 40자 이하로 써 주세요';
  if (list.some((e) => !e.archived && normName(e.name) === normName(n))) return '이미 있는 종목이에요';
  return null;
}

// ---- 입력 파싱
/** "62.5", "60kg", "62,5" → 숫자. 0~1000kg, 0.25 단위로 반올림. 잘못되면 null */
export function parseWeight(text: string): number | null {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(?:kg|㎏|킬로)?\s*$/i.exec(text);
  if (!m) return null;
  const v = Number(m[1].replace(',', '.'));
  if (!Number.isFinite(v) || v < 0 || v > 1000) return null;
  return Math.round(v * 4) / 4;
}
/** 횟수(또는 초). 1~999 정수 */
export function parseReps(text: string): number | null {
  const m = /^\s*(\d{1,3})\s*(?:회|reps?|초|s)?\s*$/i.exec(text);
  if (!m) return null;
  const v = Number(m[1]);
  return v >= 1 && v <= 999 ? v : null;
}

// ---- 계산
export const isWorking = (s: Pick<WorkoutSet, 'warmup'>) => !s.warmup;
export const setVolume = (s: Pick<WorkoutSet, 'weight' | 'reps' | 'warmup'>) => (s.warmup ? 0 : Math.round(s.weight * s.reps * 100) / 100);

/** 추정 1RM (Epley). 1회면 그 무게, 무게가 0 이면 0 */
export function epley(weight: number, reps: number): number {
  if (!(weight > 0) || !(reps > 0)) return 0;
  return Math.round((reps === 1 ? weight : weight * (1 + reps / 30)) * 10) / 10;
}

export const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));
export const fmtVolume = (kg: number) => (kg >= 10000 ? `${(kg / 1000).toFixed(1)}t` : `${Math.round(kg).toLocaleString('ko-KR')}kg`);

/** "60kg × 8", "맨몸 × 12", "+10kg × 8", "60초" */
export function fmtSet(s: Pick<WorkoutSet, 'weight' | 'reps'>, metric: Metric = 'reps', bodyweight = false): string {
  if (metric === 'seconds') return `${s.reps}초`;
  const w = s.weight > 0 ? `${bodyweight ? '+' : ''}${fmtNum(s.weight)}kg` : '맨몸';
  return `${w} × ${s.reps}`;
}

export interface Session { workout: Workout; sets: WorkoutSet[] }

/** 세트를 종목별로 묶는다 (처음 등장한 순서, 세트 번호순) */
export function groupByExercise(sets: WorkoutSet[]): { exerciseId: string; sets: WorkoutSet[] }[] {
  const order: string[] = [];
  const map = new Map<string, WorkoutSet[]>();
  for (const s of [...sets].sort((a, b) => a.done_at.localeCompare(b.done_at) || a.set_no - b.set_no)) {
    if (!map.has(s.exercise_id)) { map.set(s.exercise_id, []); order.push(s.exercise_id); }
    map.get(s.exercise_id)!.push(s);
  }
  return order.map((id) => ({ exerciseId: id, sets: map.get(id)!.sort((a, b) => a.set_no - b.set_no) }));
}

export interface SessionSummary { exercises: number; sets: number; volume: number; muscles: Partial<Record<Muscle, number>> }

/** 한 번(또는 기간)의 운동 요약: 종목 수, 본 세트 수(워밍업 제외), 총 볼륨, 부위별 세트 수 */
export function summarize(sets: WorkoutSet[], exercises: Exercise[]): SessionSummary {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const out: SessionSummary = { exercises: new Set(sets.map((s) => s.exercise_id)).size, sets: 0, volume: 0, muscles: {} };
  for (const s of sets) {
    if (s.warmup) continue;
    out.sets++;
    out.volume += setVolume(s);
    const m = byId.get(s.exercise_id)?.muscle;
    if (m) out.muscles[m] = (out.muscles[m] ?? 0) + 1;
  }
  out.volume = Math.round(out.volume);
  return out;
}

/** 이번 주(오늘 포함 7일)의 요약과 운동한 날 수 */
export function weekSummary(workouts: Workout[], sets: WorkoutSet[], exercises: Exercise[], today: string) {
  const from = addDays(today, -6);
  const ws = workouts.filter((w) => w.date >= from && w.date <= today);
  const ids = new Set(ws.map((w) => w.id));
  const inWeek = sets.filter((s) => ids.has(s.workout_id));
  const days = new Set(ws.filter((w) => inWeek.some((s) => s.workout_id === w.id)).map((w) => w.date)).size;
  return { days, ...summarize(inWeek, exercises) };
}

/** 한 종목의 지난 기록: 기준 날짜보다 앞선 가장 최근 운동의 본 세트들 (세트 번호순). 입력칸 자동 채우기용 */
export function lastPerformance(workouts: Workout[], sets: WorkoutSet[], exerciseId: string, beforeDate: string): { date: string; sets: WorkoutSet[] } | null {
  const wById = new Map(workouts.map((w) => [w.id, w]));
  const cand = sets.filter((s) => s.exercise_id === exerciseId && !s.warmup && (wById.get(s.workout_id)?.date ?? '9') < beforeDate);
  if (!cand.length) return null;
  const date = cand.map((s) => wById.get(s.workout_id)!.date).sort().pop()!;
  return { date, sets: cand.filter((s) => wById.get(s.workout_id)!.date === date).sort((a, b) => a.set_no - b.set_no) };
}

/** 다음 세트 입력칸 기본값: 방금 한 세트 → 지난번 같은 번째 세트 → 지난번 마지막 세트 → 없음 */
export function suggestNext(current: WorkoutSet[], last: { sets: WorkoutSet[] } | null): { weight: number; reps: number } | null {
  const working = current.filter(isWorking);
  const prev = working[working.length - 1];
  if (prev) return { weight: prev.weight, reps: prev.reps };
  const ref = last?.sets[working.length] ?? last?.sets[last.sets.length - 1];
  return ref ? { weight: ref.weight, reps: ref.reps } : null;
}

export interface Best { weight: number; reps: number; e1rm: number; date: string }

/** 종목의 최고 기록들: 가장 무거운 본 세트, 추정 1RM 최고 */
export function bestOf(workouts: Workout[], sets: WorkoutSet[], exerciseId: string): { heaviest: Best | null; e1rm: Best | null } {
  const wById = new Map(workouts.map((w) => [w.id, w]));
  let heaviest: Best | null = null;
  let e1: Best | null = null;
  for (const s of sets) {
    if (s.exercise_id !== exerciseId || s.warmup) continue;
    const date = wById.get(s.workout_id)?.date;
    if (!date) continue;
    const b = { weight: s.weight, reps: s.reps, e1rm: epley(s.weight, s.reps), date };
    if (!heaviest || b.weight > heaviest.weight || (b.weight === heaviest.weight && b.reps > heaviest.reps)) heaviest = b;
    if (b.e1rm > 0 && (!e1 || b.e1rm > e1.e1rm)) e1 = b;
  }
  return { heaviest, e1rm: e1 };
}

/** 이 세트가 개인 최고 기록(추정 1RM)인지. 이전 기록이 하나도 없으면(처음 해 본 종목) 기록 갱신으로 치지 않는다 */
export function isPersonalBest(set: WorkoutSet, workouts: Workout[], sets: WorkoutSet[]): boolean {
  if (set.warmup || !(set.weight > 0)) return false;
  const wById = new Map(workouts.map((w) => [w.id, w]));
  const date = wById.get(set.workout_id)?.date;
  if (!date) return false;
  const e = epley(set.weight, set.reps);
  let hasEarlier = false;
  for (const s of sets) {
    if (s.id === set.id || s.exercise_id !== set.exercise_id || s.warmup) continue;
    const d = wById.get(s.workout_id)?.date;
    if (!d) continue;
    // 같은 날은 앞선 세트(세트 번호가 작은)만 이전 기록으로 본다
    const earlier = d < date || (d === date && s.workout_id === set.workout_id && s.set_no < set.set_no);
    if (!earlier) continue;
    hasEarlier = true;
    if (epley(s.weight, s.reps) >= e) return false;
  }
  return hasEarlier;
}

export interface ProgressPoint { date: string; top: number; e1rm: number; volume: number; sets: number }

/** 종목별 운동일 추이 (오래된 → 최신, 최근 n번) */
export function progression(workouts: Workout[], sets: WorkoutSet[], exerciseId: string, n = 12): ProgressPoint[] {
  const wById = new Map(workouts.map((w) => [w.id, w]));
  const byDate = new Map<string, ProgressPoint>();
  for (const s of sets) {
    if (s.exercise_id !== exerciseId || s.warmup) continue;
    const date = wById.get(s.workout_id)?.date;
    if (!date) continue;
    const p = byDate.get(date) ?? { date, top: 0, e1rm: 0, volume: 0, sets: 0 };
    p.top = Math.max(p.top, s.weight);
    p.e1rm = Math.max(p.e1rm, epley(s.weight, s.reps));
    p.volume += setVolume(s);
    p.sets++;
    byDate.set(date, p);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-n).map((p) => ({ ...p, volume: Math.round(p.volume) }));
}

/** 세트 번호를 1부터 다시 매긴다 (삭제 뒤) */
export function renumber(sets: WorkoutSet[]): { id: string; set_no: number }[] {
  return [...sets].sort((a, b) => a.set_no - b.set_no || a.done_at.localeCompare(b.done_at)).map((s, i) => ({ id: s.id, set_no: i + 1 }));
}

/** 최근에 한 종목 id (최신순, 중복 제거). 종목 고르기 화면의 "최근" 목록 */
export function recentExerciseIds(workouts: Workout[], sets: WorkoutSet[], n = 8): string[] {
  const wById = new Map(workouts.map((w) => [w.id, w]));
  const last = new Map<string, string>();
  for (const s of sets) {
    const d = wById.get(s.workout_id)?.date;
    if (d && (last.get(s.exercise_id) ?? '') < d) last.set(s.exercise_id, d);
  }
  return [...last.entries()].sort((a, b) => b[1].localeCompare(a[1])).slice(0, n).map(([id]) => id);
}

/** 쉬는 시간 남은 초를 "1:30" 으로 */
export const fmtClock = (sec: number) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.max(0, sec) % 60).padStart(2, '0')}`;
