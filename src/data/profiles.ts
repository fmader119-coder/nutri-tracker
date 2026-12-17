import { asc, eq, isNull } from 'drizzle-orm';

import type { GoalProfile } from '@/domain/day-plan';
import { validateGoalSpec, type GoalSpec } from '@/domain/goals';
import { uuidv7 } from '@/domain/ids';
import type { AppDb } from '@/db/types';
import { goalProfiles, type GoalProfileRow } from '@/db/schema';

export function rowToProfile(row: GoalProfileRow): GoalProfile {
  return {
    id: row.id,
    name: row.name,
    emoji: row.emoji,
    sortOrder: row.sortOrder,
    spec: row.spec,
    archivedAt: row.archivedAt,
  };
}

/** Alle nicht gelöschten Profile (inkl. archivierter, damit alte Tage auflösbar bleiben). */
export const profilesQuery = (db: AppDb) =>
  db.select().from(goalProfiles).where(isNull(goalProfiles.deletedAt)).orderBy(asc(goalProfiles.sortOrder));

export function listProfiles(db: AppDb): GoalProfile[] {
  return profilesQuery(db).all().map(rowToProfile);
}

export function getProfile(db: AppDb, id: string): GoalProfile | null {
  const row = db.select().from(goalProfiles).where(eq(goalProfiles.id, id)).get();
  return row && !row.deletedAt ? rowToProfile(row) : null;
}

export interface ProfileInput {
  name: string;
  emoji: string;
  spec: GoalSpec;
}

function assertValid(input: ProfileInput) {
  const errors = validateGoalSpec(input.spec);
  if (!input.name.trim()) errors.unshift('Bitte einen Namen vergeben.');
  if (errors.length) throw new Error(errors.join('\n'));
}

export function createProfile(db: AppDb, input: ProfileInput, now: number = Date.now()): string {
  assertValid(input);
  const id = uuidv7(now);
  const maxOrder = listProfiles(db).reduce((m, p) => Math.max(m, p.sortOrder), -1);
  db.insert(goalProfiles)
    .values({
      id,
      name: input.name.trim(),
      emoji: input.emoji || '🎯',
      sortOrder: maxOrder + 1,
      spec: input.spec,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return id;
}

export function updateProfile(db: AppDb, id: string, input: ProfileInput, now: number = Date.now()): void {
  assertValid(input);
  db.update(goalProfiles)
    .set({ name: input.name.trim(), emoji: input.emoji || '🎯', spec: input.spec, updatedAt: now, dirty: true })
    .where(eq(goalProfiles.id, id))
    .run();
}

export function duplicateProfile(db: AppDb, id: string, now: number = Date.now()): string {
  const p = getProfile(db, id);
  if (!p) throw new Error('Profil nicht gefunden');
  return createProfile(db, { name: `${p.name} (Kopie)`, emoji: p.emoji, spec: p.spec }, now);
}

/** Archivieren statt Löschen: Vergangene Tage, die das Profil nutzen, behalten ihre Bezeichnung. */
export function archiveProfile(db: AppDb, id: string, now: number = Date.now()): void {
  db.update(goalProfiles).set({ archivedAt: now, updatedAt: now, dirty: true }).where(eq(goalProfiles.id, id)).run();
}
