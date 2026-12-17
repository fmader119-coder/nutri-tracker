import { describe, expect, it, vi } from 'vitest';

import { notifyTablesChanged, subscribeTables, tablesVersion, writtenTable } from '@/db/changes';

describe('Änderungsverfolgung (Web-Live-Abfragen)', () => {
  it('erkennt schreibende SQL-Befehle von Drizzle', () => {
    expect(writtenTable('insert into "diary_entries" ("id") values (?)')).toBe('diary_entries');
    expect(writtenTable('update "day_plans" set "profile_id" = ?')).toBe('day_plans');
    expect(writtenTable('delete from `foods` where 1')).toBe('foods');
    expect(writtenTable('INSERT OR REPLACE INTO settings VALUES (?)')).toBe('settings');
    expect(writtenTable('CREATE TABLE x (a)')).toBe('*');
    expect(writtenTable('select * from "foods"')).toBeNull();
    expect(writtenTable('begin')).toBeNull();
  });

  it('benachrichtigt nur Abonnenten der geänderten Tabellen', () => {
    const onDiary = vi.fn();
    const onFoods = vi.fn();
    const off = subscribeTables(['diary_entries'], onDiary);
    subscribeTables(['foods'], onFoods);
    const before = tablesVersion(['diary_entries']);
    notifyTablesChanged(['diary_entries', 'diary_entries']);
    expect(onDiary).toHaveBeenCalledTimes(1);
    expect(onFoods).not.toHaveBeenCalled();
    expect(tablesVersion(['diary_entries'])).toBe(before + 1);
    off();
    notifyTablesChanged(['diary_entries']);
    expect(onDiary).toHaveBeenCalledTimes(1);
  });
});
