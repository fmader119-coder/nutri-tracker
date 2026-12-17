import { dayPlanQuery, rowToDayPlan } from '@/data/day-plans';
import { entriesForDateQuery } from '@/data/diary';
import { profilesQuery, rowToProfile } from '@/data/profiles';
import { parseSettings, settingsQuery } from '@/data/settings';
import { latestWeightQuery } from '@/data/weights';
import { db } from '@/db/client';
import { useLiveQuery } from '@/db/live';
import { bodyWeights, dayPlans, diaryEntries, goalProfiles, settings as settingsTable } from '@/db/schema';
import type { DateKey } from '@/domain/dates';
import { resolveDayTargets, sortProfiles } from '@/domain/day-plan';
import { summarizeDay } from '@/domain/diary';

/** Reaktive Profile + Einstellungen (Wochenplan, Standardprofil). */
export function useProfiles() {
  const profileRows = useLiveQuery(() => profilesQuery(db).all(), [goalProfiles]);
  const settingRows = useLiveQuery(() => settingsQuery(db).all(), [settingsTable]);
  const all = profileRows.map(rowToProfile);
  return {
    all,
    active: sortProfiles(all.filter((p) => !p.archivedAt)),
    settings: parseSettings(settingRows),
  };
}

export function useBodyWeight(date: DateKey): number | undefined {
  return useLiveQuery(() => latestWeightQuery(db, date).get(), [bodyWeights])?.weightKg;
}

/** Alles, was die Tagebuch-Ansicht für einen Tag braucht – aktualisiert sich bei jeder DB-Änderung. */
export function useDay(date: DateKey) {
  const { all, active, settings } = useProfiles();
  const planRow = useLiveQuery(() => dayPlanQuery(db, date).get(), [dayPlans]);
  const entries = useLiveQuery(() => entriesForDateQuery(db, date).all(), [diaryEntries]);
  const bodyWeightKg = useBodyWeight(date);

  const dayPlan = rowToDayPlan(planRow);
  const day = resolveDayTargets({
    date,
    dayPlan,
    profiles: all,
    schedule: settings.weekSchedule,
    defaultProfileId: settings.defaultProfileId,
    bodyWeightKg,
  });
  const summary = summarizeDay(entries, day.targets);

  return { day, dayPlan, summary, entries, profiles: active, settings, bodyWeightKg };
}
