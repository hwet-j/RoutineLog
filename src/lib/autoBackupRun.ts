import { getDb } from '../db';
import { allLogs, kvGet, kvSet, loadAll } from '../db/repo';
import { allWorkoutData } from '../db/workoutRepo';
import { runAutoBackup, type AutoResult, type AutoSource, type AutoStore } from './autoBackup';
import { makeBackup } from './backup';
import { ymd } from './dates';

/** 자동 백업 상태는 kv 에 둔다 (백업 내용에는 kv 가 들어가지 않는다) */
export const autoStore: AutoStore = {
  get: async () => kvGet(await getDb(), 'auto_backup'),
  set: async (v) => kvSet(await getDb(), 'auto_backup', v),
};

async function source(): Promise<AutoSource | null> {
  const db = await getDb();
  const { routines, times } = await loadAll(db, ymd(new Date()));
  const [logs, workout] = await Promise.all([allLogs(db), allWorkoutData(db)]);
  if (!routines.length && !logs.length && !workout.workouts.length) return null;
  const make = (now: Date) => JSON.stringify(makeBackup({ routines, times, logs }, now, workout));
  return { sig: make(new Date(0)), text: () => make(new Date()) };
}

export async function autoBackup(force = false): Promise<AutoResult> {
  const today = ymd(new Date());
  const r = await runAutoBackup(autoStore, source, { name: `routinelog-auto-${today}.json`, mime: 'application/json' }, today, force);
  if (r === 'saved') await kvSet(await getDb(), 'last_backup', today);
  return r;
}
