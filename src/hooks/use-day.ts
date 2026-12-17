import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { dayPlanQuery, rowToDayPlan } from '@/data/day-plans';
import { entriesForDateQuery } from '@/data/diary';
import { profilesQuery, rowToProfile } from '@/data/profiles';
import { parseSettings, settingsQuery } from '@/data/settings';
import { latestWeightQuery } from '@/data/weights';
import { db } from '@/db/client';
import type { DateKey } from '@/domain/dates';
import { resolveDayTargets, sortProfiles } from '@/domain/day-plan';
import { summarizeDay } from '@/domain/diary';

/** Reaktive Profile + Einstellungen (Wochenplan, Standardprofil). */
export function useProfiles() {
  const { data: profileRows } = useLiveQuery(profilesQuery(db));
  const { data: settingRows } = useLiveQuery(settingsQuery(db));
  const all = profileRows.map(rowToProfile);
  return {
    all,
    active: sortProfiles(all.filter((p) => !p.archivedAt)),
    settings: parseSettings(settingRows),
  };
}

export function useBodyWeight(date: DateKey): number | undefined {
  const { data } = useLiveQuery(latestWeightQuery(db, date), [date]);
  return data[0]?.weightKg;
}

/** Alles, was die Tagebuch-Ansicht für einen Tag braucht – aktualisiert sich bei jeder DB-Änderung. */
export function useDay(date: DateKey) {
  const { all, active, settings } = useProfiles();
  const { data: planRows } = useLiveQuery(dayPlanQuery(db, date), [date]);
  const { data: entries } = useLiveQuery(entriesForDateQuery(db, date), [date]);
  const bodyWeightKg = useBodyWeight(date);

  const dayPlan = rowToDayPlan(planRows[0]);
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
