import * as DocumentPicker from 'expo-document-picker';

import { parseFit, type FitSummary } from '@/domain/fit';
import { todayKey, type DateKey } from '@/domain/dates';
import type { AppDb } from '@/db/types';

import { getLocal } from './local';
import { addFitTraining } from './trainings';
import { latestWeight } from './weights';

async function readBytes(asset: DocumentPicker.DocumentPickerAsset): Promise<Uint8Array> {
  // Web: File-Objekt; iOS/Android: lokale Kopie im Cache
  if (asset.file) return new Uint8Array(await asset.file.arrayBuffer());
  const res = await fetch(asset.uri);
  return new Uint8Array(await res.arrayBuffer());
}

const fitOptions = (db: AppDb, date: DateKey) => ({
  weightKg: latestWeight(db, date),
  maxHr: Number(getLocal(db, 'maxHr')) || undefined,
});

/** Eine FIT-Datei zum Anhängen auswählen und auswerten (noch nicht speichern). `null`, wenn abgebrochen. */
export async function pickFit(db: AppDb, date: DateKey): Promise<FitSummary | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  return picked.canceled ? null : parseFit(await readBytes(picked.assets[0]), fitOptions(db, date));
}

/** Ältere Trainings für den Verlauf übernehmen (zählen nicht zum kcal-Ziel). Dateiauswahl → FIT auswerten → speichern. `null`, wenn abgebrochen. */
export async function importFitFiles(
  db: AppDb,
): Promise<{ added: string[]; duplicates: number; errors: string[] } | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
  if (picked.canceled) return null;
  const options = fitOptions(db, todayKey());
  const out = { added: [] as string[], duplicates: 0, errors: [] as string[] };
  for (const asset of picked.assets) {
    try {
      const summary = parseFit(await readBytes(asset), options);
      const res = addFitTraining(db, summary);
      if (res.duplicate) out.duplicates++;
      else out.added.push(res.id);
    } catch (e) {
      out.errors.push(`${asset.name}: ${(e as Error).message}`);
    }
  }
  return out;
}
