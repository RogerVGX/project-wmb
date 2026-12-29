import type { HtmlOptions } from '../shared/contracts.cjs';

export async function encodeImage(file: Blob, format: HtmlOptions['format']) {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/' + format, 0.9);
    if (data.length > 6000000) throw new Error('Imagen demasiado grande. Prueba JPG o WebP.');
    return data;
  } finally { bitmap.close(); }
}
