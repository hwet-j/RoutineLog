/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock 이후에 화면을 불러오려고 require 를 쓴다 */
/**
 * 화면 스모크 테스트: 실제 DB(네이티브) 없이 가짜 저장소로 주요 화면이 예외 없이 그려지는지 확인한다.
 * (기기에서 처음 열었을 때 흔한 런타임 오류 — 훅 순서, undefined 접근, 잘못된 import — 를 잡는 용도)
 */
import React from 'react';
import { Alert } from 'react-native';
import renderer, { act } from 'react-test-renderer';

import { log, routine, time } from './helpers';

const R = [
  routine({ id: 'm1', name: '혈압약', kind: 'medication', detail: '1정, 식후', icon: null }),
  routine({ id: 's1', name: '비타민D', kind: 'supplement', nag_minutes: 15, notify_style: 'sound' }),
  routine({ id: 'h1', name: '물 마시기', kind: 'habit', daily_target: 8, unit: '잔' }),
  routine({ id: 'h2', name: '러닝', kind: 'habit', schedule: 'weekly_count', weekly_count: 3, unit: 'km' }),
  routine({ id: 'a1', name: '옛날 약', kind: 'medication', archived: 1 }),
];
const T = [time('08:00', 'm1', '아침'), time('21:00', 'm1', '저녁'), time('09:00', 's1'), time('10:00', 'h1')];
const L = [
  log({ routine_id: 'm1', date: '2026-11-27', slot: '08:00', note: '식후에 먹음' }),
  log({ routine_id: 'h1', date: '2026-11-27', count: 3 }),
  log({ routine_id: 'h2', date: '2026-11-25', value: 5, note: '한강 러닝' }),
  log({ routine_id: 's1', date: '2026-11-26', slot: '09:00', status: 'skipped' }),
];
const mockStore = {
  ready: true, error: null, routines: R, times: T, logs: L,
  settings: { dayStart: '00:00', notifyStyle: 'vibrate', nagDefault: null, exactAlarm: false }, setSetting: jest.fn(),
  today: '2026-11-27', nowTime: '12:00', now: new Date(2026, 10, 27, 12),
  routineById: new Map(R.map((r) => [r.id, r])), timesOf: (id: string) => T.filter((t) => t.routine_id === id),
  mutate: jest.fn(async (fn: (db: unknown) => unknown) => fn({})), refresh: jest.fn(),
  checkSlot: jest.fn(), uncheckSlot: jest.fn(), habitAdd: jest.fn(), habitRemove: jest.fn(), removeLog: jest.fn(), removeRoutine: jest.fn(), archive: jest.fn(),
  notice: null, showNotice: jest.fn(), clearNotice: jest.fn(),
};
let mockParams: Record<string, string> = {};

jest.mock('../src/store', () => ({ useRoutines: () => mockStore, RoutineProvider: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  router: { push: jest.fn(), back: jest.fn(), setParams: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn() },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => { require('react').useEffect(cb, []); },
  Stack: { Screen: () => null },
  Tabs: Object.assign(() => null, { Screen: () => null }),
  Redirect: () => null,
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('expo-file-system', () => ({ File: class {}, Directory: class {}, Paths: { cache: '' } }));
jest.mock('expo-sharing', () => ({}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-constants', () => ({ expoConfig: { version: '1.0.0' } }));
jest.mock('expo-notifications', () => ({
  getAllScheduledNotificationsAsync: async () => [], getPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
  requestPermissionsAsync: async () => ({ granted: true }), setNotificationChannelAsync: jest.fn(), setNotificationCategoryAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(), cancelScheduledNotificationAsync: jest.fn(), dismissNotificationAsync: jest.fn(),
  AndroidImportance: { HIGH: 4, LOW: 2 }, AndroidNotificationVisibility: { PUBLIC: 1, PRIVATE: 2 }, SchedulableTriggerInputTypes: { DATE: 'date', TIME_INTERVAL: 'timeInterval' },
}));
jest.mock('../src/db', () => ({ getDb: async () => ({}), getRecovery: () => null, listCorruptFiles: async () => [], deleteCorruptFile: async () => true }));
jest.mock('../src/db/repo', () => ({ listLogs: async () => mockLogs(), allLogs: async () => mockLogs(), duplicateRoutine: jest.fn(), insertRoutine: jest.fn(), updateRoutine: jest.fn(), updateLog: jest.fn(), upsertLog: jest.fn(), restoreBackup: jest.fn(), wipeAll: jest.fn() }));
const mockLogs = () => L;
jest.mock('../src/db/workoutRepo', () => ({ allWorkoutData: async () => ({ exercises: [], workouts: [], sets: [] }), seedExercises: async () => {} }));
jest.mock('../src/workoutStore', () => ({ useWorkouts: () => mockW, WorkoutProvider: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');

const render = async (el: React.ReactElement) => {
  let r!: renderer.ReactTestRenderer;
  await act(async () => { r = renderer.create(el); });
  return r;
};
// 렌더 트리에서 글자만 이어 붙인다 (props 에 순환 참조가 있어 JSON.stringify 는 못 쓴다)
const collect = (n: unknown): string => (n == null ? '' : typeof n === 'string' ? n : Array.isArray(n) ? n.map(collect).join('') : collect((n as { children?: unknown }).children));
const text = (r: renderer.ReactTestRenderer) => collect(r.toJSON());

// 첫 테스트는 화면과 RN 모듈을 처음 불러오느라 느린 CI 러너에서 5초를 넘길 수 있다
jest.setTimeout(60_000);

beforeAll(() => { jest.useFakeTimers().setSystemTime(new Date(2026, 10, 27, 12)); });
afterAll(() => { jest.useRealTimers(); });
beforeEach(() => { mockParams = {}; });

test('오늘: 날짜, 진행 링, 카드(복약 슬롯·습관 횟수·주 N회)', async () => {
  const Today = require('../src/app/(tabs)/index').default;
  const s = text(await render(<Today />));
  expect(s).toContain('11월 27일 (금)');
  expect(s).toContain('혈압약');
  expect(s).toContain('비타민D');
  expect(s).toContain('물 마시기');
  expect(s).toContain('3/8');
  expect(s).toContain('이번 주');
  expect(s).not.toContain('옛날 약'); // 보관한 루틴은 제외
});

test('오늘: 알림에서 들어온 강조/날짜 파라미터', async () => {
  mockParams = { date: '2026-11-26', highlight: 'm1:2026-11-26:08:00' };
  const Today = require('../src/app/(tabs)/index').default;
  const s = text(await render(<Today />));
  expect(s).toContain('11월 26일 (목)');
  expect(s).toContain('놓쳤어요');
});

test('기록: 목록·검색·필터', async () => {
  const History = require('../src/app/(tabs)/history').default;
  const s = text(await render(<History />));
  expect(s).toContain('기록');
  expect(s).toContain('식후에 먹음');
  expect(s).toContain('한강 러닝');
  expect(s).toContain('건너뜀');
});

test('루틴 탭: 종류별 그룹, 보관함, 요약', async () => {
  const Routines = require('../src/app/(tabs)/routines').default;
  const s = text(await render(<Routines />));
  expect(s).toContain('복약');
  expect(s).toContain('영양제');
  expect(s).toContain('습관');
  expect(s).toContain('매일 · 08:00, 21:00');
  expect(s).toContain('주 3회');
  expect(s).toContain('보관함 1개');
  expect(s).toContain('소리');
});

test('통계 탭과 루틴 통계', async () => {
  const Stats = require('../src/app/(tabs)/stats').default;
  const s = text(await render(<Stats />));
  expect(s).toContain('통계');
  expect(s).toContain('혈압약');
  mockParams = { id: 'h1' };
  const Detail = require('../src/app/routine-stats/[id]').default;
  const d = text(await render(<Detail />));
  expect(d).toContain('물 마시기');
  expect(d).toContain('현재 연속');
  mockParams = { id: 'm1' };
  expect(text(await render(<Detail />))).toContain('복약 순응도');
  mockParams = { id: 'nope' };
  expect(text(await render(<Detail />))).toContain('찾을 수 없어요');
});

test('설정: 알림 방식·테스트 알림·하루 시작', async () => {
  const Settings = require('../src/app/(tabs)/settings').default;
  const s = text(await render(<Settings />));
  expect(s).toContain('기본 알림 방식');
  expect(s).toContain('소리');
  expect(s).toContain('진동');
  expect(s).toContain('조용히');
  expect(s).toContain('테스트 알림');
  expect(s).toContain('하루 시작 시각');
});

test('루틴 폼: 새 루틴(딥링크 미리채움)과 수정', async () => {
  const Form = require('../src/app/routine/[id]').default;
  mockParams = { id: 'new', name: '오메가3', kind: 'supplement', times: '09:00,21:00', days: '1111100', detail: '1캡슐' };
  const s = text(await render(<Form />));
  expect(s).toContain('알림 방식');
  expect(s).toContain('조용히');
  expect(s).toContain('저장');
  mockParams = { id: 'm1' };
  const e = text(await render(<Form />));
  expect(e).toContain('복제');
  expect(e).toContain('삭제');
});

test('기록 폼: 새 기록(습관)과 수정(복약)', async () => {
  const Log = require('../src/app/log/[id]').default;
  mockParams = { id: 'new', routine: 'h2', date: '2026-11-27' };
  const n = text(await render(<Log />));
  expect(n).toContain('얼마나 했나요');
  expect(n).toContain('메모');
  mockParams = { id: L[0].id };
  const e = text(await render(<Log />));
  expect(e).toContain('혈압약');
  expect(e).toContain('실제로 체크한 시각');
  expect(e).toContain('삭제');
});

test('백업 화면', async () => {
  const Backup = require('../src/app/settings/backup').default;
  const s = text(await render(<Backup />));
  expect(s).toContain('백업 (JSON)');
  expect(s).toContain('CSV');
});


// ---- 운동
const { BUILTIN_EXERCISES: BX } = require('../src/lib/workout');
const WEX = BX.map((e: object) => ({ ...e, created_at: '2026-01-01T00:00:00Z' }));
const WW = [
  { id: 'w1', date: '2026-11-27', title: null, note: null, created_at: '' },
  { id: 'w0', date: '2026-11-25', title: null, note: '컨디션 좋음', created_at: '' },
];
const WS = [
  { id: 'a1', workout_id: 'w0', exercise_id: 'ex_bench_press', set_no: 1, weight: 60, reps: 8, warmup: 0, note: null, done_at: '2026-11-25T10:00:00Z' },
  { id: 'a2', workout_id: 'w0', exercise_id: 'ex_deadlift', set_no: 1, weight: 100, reps: 5, warmup: 0, note: null, done_at: '2026-11-25T10:20:00Z' },
  { id: 'b1', workout_id: 'w1', exercise_id: 'ex_bench_press', set_no: 1, weight: 62.5, reps: 8, warmup: 0, note: null, done_at: '2026-11-27T10:00:00Z' },
];
const mockW = {
  ready: true, exercises: WEX, workouts: WW, sets: WS,
  exerciseById: new Map(WEX.map((e: { id: string }) => [e.id, e])),
  workoutOn: (d: string) => WW.find((w) => w.date === d),
  setsOn: (d: string) => { const w = WW.find((x) => x.date === d); return w ? WS.filter((x) => x.workout_id === w.id) : []; },
  draftsOn: (d: string) => (d === '2026-11-27' ? ['ex_squat'] : []),
  addDraft: jest.fn(), dropDraft: jest.fn(), addSetTo: jest.fn(async () => 'new'), editSet: jest.fn(), removeSet: jest.fn(), removeExercise: jest.fn(), removeWorkoutOn: jest.fn(), moveWorkoutDate: jest.fn(async () => {}),
  saveNote: jest.fn(), createExercise: jest.fn(async () => 'ex_u_1'), setExerciseArchived: jest.fn(), reloadWorkouts: jest.fn(),
};

test('운동 탭: 오늘 기록은 읽기 전용 요약(편집 입력 없음), 지난 운동 목록', async () => {
  const Workout = require('../src/app/(tabs)/workout').default;
  const s = text(await render(<Workout />));
  expect(s).toContain('운동');
  expect(s).toContain('벤치프레스');
  expect(s).toContain('62.5kg × 8');
  expect(s).toContain('🏆'); // 60×8 보다 무거워서 최고 기록
  expect(s).toContain('편집');
  expect(s).not.toContain('세트 추가'); // 입력은 수정 화면에만 있다
  expect(s).not.toContain('쉬는 시간');
  expect(s).not.toContain('11월 25일 (수)'); // 기록은 '기록' 칸에
  const r = await render(<Workout />);
  const seg = (label: string) => r.root.findAll((n: renderer.ReactTestInstance) => typeof n.props.onPress === 'function' && n.props.accessibilityLabel === `운동 ${label}`)[0];
  await act(async () => { seg('기록').props.onPress(); });
  const log = text(r);
  expect(log).toContain('11월 25일 (수)');
  expect(log).toContain('벤치프레스 · 데드리프트');
  await act(async () => { seg('종목').props.onPress(); });
  const moves = text(r);
  expect(moves).toContain('가슴');
  expect(moves).toContain('스쿼트');
});

test('운동 편집 화면: 종목 카드(초안 종목·지난번 기록)와 세트 추가', async () => {
  const Edit = require('../src/app/workout/edit/[date]').default;
  mockParams = { date: '2026-11-27' };
  const r = await render(<Edit />);
  const s = text(r);
  expect(s).toContain('운동한 날짜');
  expect(s).toContain('스쿼트'); // 세트 없이 골라 둔 종목
  expect(s).toContain('지난번 60kg × 8');
  expect(s).toContain('쉬는 시간');
  const btn = r.root.findAll((n: renderer.ReactTestInstance) => typeof n.props.onPress === 'function' && n.props.accessibilityLabel === '2세트 추가');
  expect(btn.length).toBeGreaterThan(0);
  mockW.addSetTo.mockClear();
  await act(async () => { await btn[0].props.onPress(); });
  expect(mockW.addSetTo).toHaveBeenCalledTimes(1);
  expect(mockW.addSetTo.mock.calls[0].slice(0, 4)).toEqual(['2026-11-27', 'ex_bench_press', 62.5, 8]);
});

test('운동 편집 화면: 날짜 바꾸기 (빈 날짜는 바로, 기록 있는 날짜는 합치기 확인)', async () => {
  const Edit = require('../src/app/workout/edit/[date]').default;
  mockParams = { date: '2026-11-27' };
  const r = await render(<Edit />);
  const find = (label: string) => r.root.findAll((n: renderer.ReactTestInstance) => typeof n.props.onPress === 'function' && n.props.accessibilityLabel === label)[0];
  mockW.moveWorkoutDate.mockClear();
  await act(async () => { await find('하루 뒤로 옮기기').props.onPress(); });
  expect(mockW.moveWorkoutDate).toHaveBeenCalledWith('2026-11-27', '2026-11-28');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockW.moveWorkoutDate.mockClear();
  await act(async () => { await find('하루 전으로 옮기기').props.onPress(); }); // 11-26 은 기록 없음
  expect(mockW.moveWorkoutDate).toHaveBeenCalledWith('2026-11-27', '2026-11-26');
  mockParams = { date: '2026-11-26' };
  const r2 = await render(<Edit />);
  mockW.moveWorkoutDate.mockClear();
  const prev = r2.root.findAll((n: renderer.ReactTestInstance) => n.props.accessibilityLabel === '하루 전으로 옮기기' && typeof n.props.onPress === 'function')[0];
  await act(async () => { await prev.props.onPress(); }); // 11-25 은 기록 있음 → 확인창
  expect(alert).toHaveBeenCalled();
  expect(mockW.moveWorkoutDate).not.toHaveBeenCalled();
  alert.mockRestore();
});

test('운동 기록(지난 날짜)과 종목 기록 화면', async () => {
  const Day = require('../src/app/workout/[date]').default;
  mockParams = { date: '2026-11-25' };
  const d = text(await render(<Day />));
  expect(d).toContain('벤치프레스');
  expect(d).toContain('데드리프트');
  expect(d).toContain('100kg × 5');
  expect(d).toContain('컨디션 좋음'); // 메모는 읽기 전용 텍스트
  expect(d).not.toContain('세트 추가');
  mockParams = { date: '2026-11-20' };
  expect(text(await render(<Day />))).toContain('운동 기록하기'); // 기록 없는 날
  const Ex = require('../src/app/workout/exercise/[id]').default;
  mockParams = { id: 'ex_bench_press' };
  const e = text(await render(<Ex />));
  expect(e).toContain('가슴 · 바벨');
  expect(e).toContain('가장 무겁게');
  expect(e).toContain('62.5kg × 8');
  expect(e).toContain('추정 1RM');
  expect(e).toContain('운동일별 최고 무게');
  mockParams = { id: 'ex_squat' };
  expect(text(await render(<Ex />))).toContain('아직 이 종목의 기록이 없어요');
});

test('종목 고르기: 목록·최근 종목·검색', async () => {
  const Pick = require('../src/app/workout/pick').default;
  mockParams = { date: '2026-11-27' };
  const s = text(await render(<Pick />));
  expect(s).toContain('최근에 한 종목');
  expect(s).toContain('벤치프레스');
  expect(s).toContain('데드리프트');
  expect(s).toContain('새 종목 직접 만들기');
  expect(s).toContain('바벨');
  expect(s).toContain('덤벨');
});
