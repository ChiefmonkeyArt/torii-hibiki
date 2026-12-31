// imgworker.ts — converts pictures for imaging.ts in a process of its own, so
// the memory goes back to the server when it stops (ADR-0013). A file in, WebP
// without metadata out; no network, no secret. GPL-3.0-or-later.
import sharp from 'sharp';
sharp.cache(false);
sharp.concurrency(1);
process.on('disconnect', () => process.exit());
process.on('message', async ({ id, file, w }: { id: number; file: string; w: number }) => {
  let error: string | undefined;
  try {
    await sharp(file, { limitInputPixels: 40e6, animated: false, failOn: 'error' })
      .rotate().resize({ width: w, height: w * 2, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 74, effort: 3 }).toFile(file + '.webp');
  } catch (e) { error = String(e.message).split('\n')[0]; }
  process.send!({ id, error });
});
