import { and, between, isNull } from 'drizzle-orm';

import type { DateKey } from '@/domain/dates';
import { resolveDayTargets, usesPlan } from '@/domain/day-plan';
import { summarizeDay, type DaySummary } from '@/domain/diary';
import { plannedTraining } from '@/domain/phases';
import type { AppDb } from '@/db/types';
import { dayPlans } from '@/db/schema';

import { rowToDayPlan } from './day-plans';
import { entriesBetweenQuery } from './diary';
import { listPhases } from './phases';
import { listProfiles } from './profiles';
import { getSetting } from './settings';
import { loggedQuery, sumLogged } from './trainings';
import { weightsQuery } from './weights';

const groupByDate = <T extends { date: string }>(rows: readonly T[]) => {
  const map = new Map<DateKey, T[]>();
  for (const r of rows) {
    const list = map.get(r.date);
    if (list) list.push(r);
    else map.set(r.date, [r]);
  }
  return map;
};

/** Tagessummen mit Zielen für alle Tage mit Einträgen; lädt alles auf einmal statt pro Tag. */
export function loadStatDays(db: AppDb, from: DateKey, to: DateKey): Map<DateKey, DaySummary> {
  const entries = groupByDate(entriesBetweenQuery(db, from, to).all());
  const plans = new Map(
    db
      .select()
      .from(dayPlans)
      .where(and(between(dayPlans.date, from, to), isNull(dayPlans.deletedAt)))
      .all()
      .map((r) => [r.date, rowToDayPlan(r)]),
  );
  const logged = groupByDate(loggedQuery(db).all());
  const profiles = listProfiles(db);
  const phases = listPhases(db);
  const schedule = getSetting(db, 'weekSchedule');
  const defaultProfileId = getSetting(db, 'defaultProfileId');
  const mealPlan = getSetting(db, 'mealPlan');
  const weights = weightsQuery(db).all();

  const out = new Map<DateKey, DaySummary>();
  for (const [date, list] of entries) {
    const dayPlan = plans.get(date) ?? null;
    const bodyWeightKg = weights.findLast((w) => w.date <= date)?.weightKg;
    const day = resolveDayTargets({
      date,
      dayPlan,
      profiles,
      schedule,
      defaultProfileId,
      bodyWeightKg,
      planned: usesPlan(dayPlan) ? plannedTraining(phases, date, bodyWeightKg, {}) : null,
      loggedKcal: sumLogged(logged.get(date) ?? []),
    });
    out.set(date, summarizeDay(list, day.targets, mealPlan));
  }
  return out;
}
