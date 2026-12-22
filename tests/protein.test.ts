import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import initSqlJs from 'sql.js';
import { expect, it } from 'vitest';

import { raiseProteinGoal, resolveDay } from '@/data/day-plans';
import { addQuickEntry } from '@/data/diary';
import { listProfiles, updateProfile } from '@/data/profiles';
import { seedDefaults } from '@/data/seed';
import { setWeight } from '@/data/weights';
import * as schema from '@/db/schema';
import type { AppDb } from '@/db/types';

const [YESTERDAY, D] = ['2026-12-21', '2026-12-22'];

it('Eiweißziel ist das Doppelte des Körpergewichts, auch wenn danach gewogen oder umgestellt wird', async () => {
  const SQL = await initSqlJs();
  const d = drizzle(new SQL.Database(), { schema });
  migrate(d, { migrationsFolder: 'drizzle' });
  const db: AppDb = d;
  seedDefaults(db);
  const old = { mode: 'perKg', value: 1.8 } as const;
  for (const p of listProfiles(db)) updateProfile(db, p.id, { ...p, spec: { ...p.spec, protein: old } });
  setWeight(db, '2026-12-01', 70);
  // Der erste Eintrag friert das Ziel des Tages ein
  for (const date of [YESTERDAY, D]) addQuickEntry(db, { date, meal: 'lunch', energyKcal: 500 });
  expect(resolveDay(db, D).targets.protein).toBe(126);

  raiseProteinGoal(db, D);
  expect(resolveDay(db, D).targets.protein).toBe(140);
  expect(resolveDay(db, YESTERDAY).targets.protein).toBe(126);
  setWeight(db, D, 74);
  expect(resolveDay(db, D).targets.protein).toBe(148);

  // Läuft nur einmal: Eigene Änderungen danach bleiben
  const [p] = listProfiles(db);
  updateProfile(db, p.id, { ...p, spec: { ...p.spec, protein: old } });
  raiseProteinGoal(db, D);
  expect(listProfiles(db)[0].spec.protein).toEqual(old);
});
