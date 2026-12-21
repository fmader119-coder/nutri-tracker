import { and, between, isNull } from 'drizzle-orm';

import type { DateKey } from '@/domain/dates';
import { resolveDayTargets, usesPlan } from '@/domain/day-plan';
import { summarizeDay } from '@/domain/diary';
import { plannedTraining } from '@/domain/phases';
import { STAT_NUTRIENTS, type StatDay } from '@/domain/stats';
import type { AppDb } from '@/db/types';
import { dayPlans } from '@/db/schema';

import { rowToDayPlan } from './day-plans';
import { entriesBetweenQuery } from './diary';
import { historyBetween } from './nutrition-history';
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
export function loadStatDays(db: AppDb, from: DateKey, to: DateKey): Map<DateKey, StatDay> {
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

  const out = new Map<DateKey, StatDay>();
  // Importierte Summen zuerst: Eigene Einträge desselben Tages ersetzen sie
  for (const row of historyBetween(db, from, to)) {
    const day: StatDay = { imported: true };
    for (const n of STAT_NUTRIENTS) {
      const consumed = row[n];
      // Das damalige Ziel ist nicht bekannt
      if (consumed != null) day[n] = { consumed, target: 0, remaining: 0, ratio: 0 };
    }
    out.set(row.date, day);
  }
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
