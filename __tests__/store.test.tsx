/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock 이후에 불러오려고 require 를 쓴다 */
/** 진짜 SQLite(node:sqlite)로 저장소를 띄워, 바뀐 것이 있을 때만 다시 읽는지 확인한다 */
import React from 'react';
import { AppState } from 'react-native';
import renderer, { act } from 'react-test-renderer';

import { SCHEMA_V1, SCHEMA_V3 } from '../src/db/schema';
import { ymd } from '../src/lib/dates';

let Sqlite: any = null;
try { Sqlite = require('node:sqlite').DatabaseSync; } catch { Sqlite = null; }

let mockDb: any;
const reads: string[] = [];
jest.mock('../src/db', () => ({ getDb: async () => mockDb, getRecovery: () => null }));
jest.mock('../src/notify', () => ({ ensureChannels: jest.fn(async () => {}), reschedule: jest.fn(async () => ({ added: 0, cancelled: 0 })), cancelSlot: jest.fn(async () => {}) }));
jest.mock('expo-haptics', () => ({ impactAsync: async () => {}, ImpactFeedbackStyle: { Light: 'light' } }));

(Sqlite ? test : test.skip)('앱으로 돌아올 때 바뀐 것이 없으면 다시 읽지 않고, 비서가 넣은 기록은 바로 보인다', async () => {
  const raw = new Sqlite(':memory:');
  raw.exec(SCHEMA_V1); raw.exec(SCHEMA_V3);
  mockDb = {
    runAsync: async (s: string, ...p: unknown[]) => raw.prepare(s).run(...p),
    getAllAsync: async (s: string, ...p: unknown[]) => { reads.push(s); return raw.prepare(s).all(...p); },
    getFirstAsync: async (s: string, ...p: unknown[]) => raw.prepare(s).get(...p) ?? null,
  };
  const today = ymd(new Date());
  raw.exec(`INSERT INTO routines(id,name,kind,schedule,weekdays,start_date,daily_target,reminder,archived,sort,created_at) VALUES('r','물','habit','daily',127,'2026-01-01',1,1,0,0,'x')`);
  const add = (id: string) => raw.exec(`INSERT INTO logs(id,routine_id,date,status,count,logged_at,source) VALUES('${id}','r','${today}','done',1,'${id}','assistant')`);
  add('1');
  const wake: ((s: string) => void)[] = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, f: (s: string) => void) => { wake.push(f); return { remove() {} }; }) as never);
  const { RoutineProvider, useRoutines, useNotice } = require('../src/store');
  const { WorkoutProvider, useWorkouts } = require('../src/workoutStore');
  let cur: any, w: any, notice: any, renders = 0;
  const Probe = () => { cur = useRoutines(); renders++; return null; };
  const W = () => { w = useWorkouts(); return null; };
  const Bar = () => { notice = useNotice(); return null; };
  let root!: renderer.ReactTestRenderer;
  await act(async () => { root = renderer.create(<RoutineProvider><WorkoutProvider><Probe /><W /><Bar /></WorkoutProvider></RoutineProvider>); });
  await act(async () => {});
  expect([cur.ready, w.ready, cur.logs.length]).toEqual([true, true, 1]);
  const count = (t: string) => reads.filter((s) => s.includes(t)).length;
  const active = async () => { reads.length = 0; await act(async () => { wake.forEach((f) => f('active')); }); await act(async () => {}); return [count('FROM logs'), count('FROM workout_sets')]; };

  const n = renders;
  expect(await active()).toEqual([0, 0]);
  expect(renders).toBe(n);

  // 알림 권한을 나중에 허용하고 돌아오면, 기록이 그대로여도 알림은 다시 예약해야 한다
  const { reschedule } = require('../src/notify');
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  await active();
  await act(async () => { jest.advanceTimersByTime(1000); });
  reschedule.mockClear();
  expect(await active()).toEqual([0, 0]);
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(reschedule).toHaveBeenCalledTimes(1);
  expect(renders).toBe(n);
  jest.useRealTimers();

  const sets = w.sets;
  add('2');
  expect(await active()).toEqual([1, 1]);
  expect(cur.logs).toHaveLength(2);
  expect(w.sets).toBe(sets); // 운동 기록은 그대로라 화면이 다시 계산하지 않는다

  const m = renders;
  await act(async () => { cur.showNotice({ text: '체크했어요' }); });
  expect(notice.text).toBe('체크했어요');
  expect(renders).toBe(m);
  await act(async () => { cur.clearNotice(); });
  await act(async () => { root.unmount(); });
});
