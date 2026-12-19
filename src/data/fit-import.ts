import * as DocumentPicker from 'expo-document-picker';

import { parseFit } from '@/domain/fit';
import { todayKey } from '@/domain/dates';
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

/** Dateiauswahl → FIT auswerten → speichern. `null`, wenn abgebrochen. */
export async function importFitFiles(
  db: AppDb,
): Promise<{ added: string[]; duplicates: number; errors: string[] } | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
  if (picked.canceled) return null;
  const weightKg = latestWeight(db, todayKey());
  const maxHr = Number(getLocal(db, 'maxHr')) || undefined;
  const out = { added: [] as string[], duplicates: 0, errors: [] as string[] };
  for (const asset of picked.assets) {
    try {
      const summary = parseFit(await readBytes(asset), { weightKg, maxHr });
      const res = addFitTraining(db, summary);
      if (res.duplicate) out.duplicates++;
      else out.added.push(res.id);
    } catch (e) {
      out.errors.push(`${asset.name}: ${(e as Error).message}`);
    }
  }
  return out;
}
