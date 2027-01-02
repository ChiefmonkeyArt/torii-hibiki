// imgworker.ts — converts pictures for imaging.ts in a process of its own, so
// the memory goes back to the server when it stops (ADR-0013). A file in, WebP
// without metadata out; no network, no secret. GPL-3.0-or-later.
import sharp from 'sharp';
import { hasQr } from './qr.ts';
sharp.cache(false);
sharp.concurrency(1);
process.on('disconnect', () => process.exit());
process.on('message', async ({ id, file, w }: { id: number; file: string; w: number }) => {
  let error: string | undefined, look: { w: number; h: number; qr: boolean } | undefined;
  try {
    // Width 0 asks for a look at the picture instead of a copy (ADR-0029).
    if (!w) {
      const pic = sharp(file, { limitInputPixels: 40e6, animated: false, failOn: 'error' }), m = await pic.metadata();
      const { data, info } = await pic.rotate().resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).greyscale().raw().toBuffer({ resolveWithObject: true });
      look = { w: m.width!, h: m.height!, qr: hasQr(data, info.width, info.height) };
    } else
    await sharp(file, { limitInputPixels: 40e6, animated: false, failOn: 'error' })
      .rotate().resize({ width: w, height: w * 2, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 74, effort: 3 }).toFile(file + '.webp');
  } catch (e) { error = String(e.message).split('\n')[0]; }
  process.send!({ id, error, look });
});
