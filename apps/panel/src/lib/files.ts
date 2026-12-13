import { shrinkPhoto } from './requests';

/** A contract scan: a photo is shrunk like any other; a PDF goes as it is, if it is small enough. */
export async function readDoc(file: File, maxPdf = 700 * 1024): Promise<{ mime: string; dataBase64: string; name: string }> {
  if (file.type === 'application/pdf') {
    if (file.size > maxPdf) throw new Error('PDF از ۷۰۰ کیلوبایت بزرگ‌تر است؛ عکس صفحهٔ اول را بفرستید');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { mime: 'application/pdf', dataBase64: btoa(bin), name: file.name };
  }
  const p = await shrinkPhoto(file);
  return { mime: p.mime, dataBase64: p.dataBase64, name: file.name };
}
