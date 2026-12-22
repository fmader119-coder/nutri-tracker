import type { LabelImage } from '@/ai/tasks';

/** Übergibt ein gerade aufgenommenes Foto an den nächsten Bildschirm (zu groß für die Adresse). */
let photo: LabelImage | null = null;

export const setPendingPhoto = (image: LabelImage | null) => {
  photo = image;
};
export const peekPendingPhoto = () => photo;
