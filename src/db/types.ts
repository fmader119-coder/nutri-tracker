import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

import type * as schema from './schema';

/**
 * Gemeinsamer Typ für die Expo-DB (App) und die sql.js-DB (Tests).
 * Repositories hängen nur von diesem Typ ab und sind dadurch ohne Gerät testbar.
 */
export type AppDb = BaseSQLiteDatabase<'sync', any, typeof schema>;
