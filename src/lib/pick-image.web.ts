import * as DocumentPicker from 'expo-document-picker';

import type { LabelImage } from '@/ai/claude';

const MAX_EDGE = 1568; // größere Bilder verkleinert die API ohnehin

/**
 * Web/iPhone: Dateiauswahl bietet „Foto aufnehmen“ an. Das Bild wird verkleinert
 * und als JPEG kodiert (Handyfotos sind sonst mehrere MB groß).
 */
export async function pickLabelImage(): Promise<LabelImage | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: 'image/*' });
  if (res.canceled) return null;
  const file = res.assets[0].file;
  if (!file) throw new Error('Bild konnte nicht gelesen werden.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  return { data: dataUrl.slice(dataUrl.indexOf(',') + 1), mediaType: 'image/jpeg' };
}
