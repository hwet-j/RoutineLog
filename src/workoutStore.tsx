import * as Haptics from 'expo-haptics';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { getDb } from './db';
import { dbVersion } from './db/repo';
import { addExercise, addSet, archiveExercise, deleteSet, deleteWorkout, ensureWorkout, loadWorkoutData, moveWorkout, removeExerciseFromWorkout, setWorkoutNote, updateSet, type WorkoutData } from './db/workoutRepo';
import { reuseTables } from './lib/reuse';
import type { Equip, Exercise, Metric, Muscle, Workout, WorkoutSet } from './lib/workout';
import { useRoutines } from './store';

interface Ctx extends WorkoutData {
  ready: boolean;
  exerciseById: Map<string, Exercise>;
  workoutOn(date: string): Workout | undefined;
  setsOn(date: string): WorkoutSet[];
  /** 세트를 아직 안 한 채 추가해 둔 종목 (화면에만 있고 첫 세트를 저장하면 기록이 된다) */
  draftsOn(date: string): string[];
  addDraft(date: string, exerciseId: string): void;
  dropDraft(date: string, exerciseId: string): void;
  addSetTo(date: string, exerciseId: string, weight: number, reps: number, warmup?: boolean): Promise<string>;
  editSet(id: string, patch: { weight?: number; reps?: number; warmup?: 0 | 1; note?: string | null }): Promise<void>;
  removeSet(id: string): Promise<void>;
  removeExercise(date: string, exerciseId: string): Promise<void>;
  removeWorkoutOn(date: string): Promise<void>;
  /** 그날의 운동 기록(과 골라 둔 종목)을 다른 날짜로 옮긴다. 옮길 날짜에 기록이 있으면 합친다 */
  moveWorkoutDate(from: string, to: string): Promise<void>;
  saveNote(date: string, p: { title?: string | null; note?: string | null }): Promise<void>;
  createExercise(e: { name: string; equip: Equip; muscle: Muscle; metric?: Metric }): Promise<string>;
  setExerciseArchived(id: string, archived: boolean): Promise<void>;
  reloadWorkouts(): Promise<void>;
}

const EMPTY: WorkoutData = { exercises: [], workouts: [], sets: [] };
const C = createContext<Ctx>(null as never);
export const useWorkouts = () => useContext(C);

export function WorkoutProvider({ children }: { children: React.ReactNode }) {
  const { today, ready: routinesReady } = useRoutines();
  const [data, setData] = useState<WorkoutData>(EMPTY);
  const [ready, setReady] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});

  const loaded = useRef({ day: '', version: -1 });
  const reloadWorkouts = useCallback(async () => {
    try {
      const db = await getDb();
      const version = await dbVersion(db);
      if (loaded.current.day === today && loaded.current.version === version) return; // 바뀐 것이 없다
      const next = await loadWorkoutData(db, today);
      loaded.current = { day: today, version };
      setData((prev) => reuseTables(prev, next));
    } finally {
      setReady(true);
    }
  }, [today]);

  useEffect(() => {
    if (!routinesReady) return;
    void reloadWorkouts();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void reloadWorkouts();
    });
    return () => sub.remove();
  }, [routinesReady, reloadWorkouts]);

  const run = useCallback(async <T,>(fn: (db: Awaited<ReturnType<typeof getDb>>) => Promise<T>): Promise<T> => {
    const r = await fn(await getDb());
    await reloadWorkouts();
    return r;
  }, [reloadWorkouts]);

  const value = useMemo<Ctx>(() => {
    const workoutOn = (date: string) => data.workouts.find((w) => w.date === date);
    return {
      ...data, ready,
      exerciseById: new Map(data.exercises.map((e) => [e.id, e])),
      workoutOn,
      setsOn: (date) => {
        const w = workoutOn(date);
        return w ? data.sets.filter((s) => s.workout_id === w.id) : [];
      },
      draftsOn: (date) => drafts[date] ?? [],
      addDraft: (date, exerciseId) => setDrafts((d) => (d[date]?.includes(exerciseId) ? d : { ...d, [date]: [...(d[date] ?? []), exerciseId] })),
      dropDraft: (date, exerciseId) => setDrafts((d) => ({ ...d, [date]: (d[date] ?? []).filter((x) => x !== exerciseId) })),
      addSetTo: async (date, exerciseId, weight, reps, warmup) => {
        const id = await run(async (db) => {
          const wid = await ensureWorkout(db, date);
          return addSet(db, { workoutId: wid, exerciseId, weight, reps, warmup });
        });
        setDrafts((d) => ({ ...d, [date]: (d[date] ?? []).filter((x) => x !== exerciseId) }));
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        return id;
      },
      editSet: (id, patch) => run((db) => updateSet(db, id, patch)),
      removeSet: (id) => run((db) => deleteSet(db, id)),
      removeExercise: async (date, exerciseId) => {
        const w = workoutOn(date);
        setDrafts((d) => ({ ...d, [date]: (d[date] ?? []).filter((x) => x !== exerciseId) }));
        if (w) await run((db) => removeExerciseFromWorkout(db, w.id, exerciseId));
      },
      removeWorkoutOn: async (date) => {
        const w = workoutOn(date);
        setDrafts((d) => ({ ...d, [date]: [] }));
        if (w) await run((db) => deleteWorkout(db, w.id));
      },
      moveWorkoutDate: async (from, to) => {
        if (from === to) return;
        setDrafts((d) => {
          const moved = d[from] ?? [];
          if (!moved.length) return d;
          const { [from]: _gone, ...rest } = d;
          return { ...rest, [to]: [...new Set([...(rest[to] ?? []), ...moved])] };
        });
        const w = workoutOn(from);
        if (w) await run((db) => moveWorkout(db, w.id, to));
      },
      saveNote: (date, p) => run(async (db) => setWorkoutNote(db, await ensureWorkout(db, date), p)),
      createExercise: (e) => run((db) => addExercise(db, e)),
      setExerciseArchived: (id, archived) => run((db) => archiveExercise(db, id, archived)),
      reloadWorkouts,
    };
  }, [data, ready, drafts, run, reloadWorkouts]);

  return <C.Provider value={value}>{children}</C.Provider>;
}
