import * as DocumentPicker from 'expo-document-picker';

import type { LabelImage } from '@/ai/claude';

/** iOS/Android: Bild wählen und als Base64 liefern. */
export async function pickLabelImage(): Promise<LabelImage | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true });
  if (res.canceled) return null;
  const asset = res.assets[0];
  const blob = await (await fetch(asset.uri)).blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'));
    reader.readAsDataURL(blob);
  });
  const mediaType = (asset.mimeType ?? 'image/jpeg') as LabelImage['mediaType'];
  return { data: dataUrl.slice(dataUrl.indexOf(',') + 1), mediaType };
}
