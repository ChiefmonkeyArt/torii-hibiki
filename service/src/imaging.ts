// imaging.ts — image re-encoding with a fallback chain, so the proxy works on
// any x86-64 or arm64 VPS:
//   1. sharp  — fastest, in a process of its own; its prebuilt binaries need an x86-64-v2 (or arm64) CPU.
//   2. vips   — the distro's libvips CLI (`libvips-tools`), built for baseline
//               CPUs. Bytes go through stdin/stdout, no temp files.
//   3. copy   — no re-encoder available: serve the original after checking its
//               magic bytes and stripping metadata (EXIF/GPS, XMP, comments)
//               in JS. No resizing.
// Every backend strips metadata and returns { body, type }.
import { execFile, fork, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs, { promises as fsp } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Imager, Log } from './types.ts';
import type { Look } from './story.ts';

export const VIPS_PATHS = ['/usr/bin/vips', '/usr/local/bin/vips'];

/** Detect a raster type from magic bytes; null if not one we serve. */
export function sniff(b: Buffer | null | undefined) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 0, 6) === 'GIF87a' || b.toString('latin1', 0, 6) === 'GIF89a') return 'image/gif';
  if (b.toString('latin1', 4, 8) === 'ftyp' && /^(avif|avis)$/.test(b.toString('latin1', 8, 12))) return 'image/avif';
  return null;
}

/** JPEG: keep APP0 (JFIF), APP2 (ICC) and APP14 (Adobe colour); drop other APPn and COM. */
export function stripJpeg(b: Buffer) {
  const out = [b.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) throw new Error('bad jpeg');
    const m = b[i + 1];
    if (m === 0xda) { out.push(b.subarray(i)); return Buffer.concat(out); } // start of scan: rest is image data
    if (m === 0xff) { i++; continue; } // fill byte
    const len = b.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > b.length) throw new Error('bad jpeg');
    const app = m >= 0xe0 && m <= 0xef;
    if (!((app && m !== 0xe0 && m !== 0xe2 && m !== 0xee) || m === 0xfe)) out.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  throw new Error('bad jpeg');
}

/** PNG: drop text, EXIF and time chunks. */
export function stripPng(b: Buffer) {
  const DROP = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);
  const out = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const len = b.readUInt32BE(i), type = b.toString('latin1', i + 4, i + 8), end = i + 12 + len;
    if (end > b.length) throw new Error('bad png');
    if (!DROP.has(type)) out.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') return Buffer.concat(out);
  }
  throw new Error('bad png');
}

/** WebP: drop EXIF and XMP chunks and clear their VP8X flags. */
export function stripWebp(b: Buffer) {
  const parts: Buffer[] = [];
  let i = 12;
  while (i + 8 <= b.length) {
    const type = b.toString('latin1', i, i + 4), len = b.readUInt32LE(i + 4), end = i + 8 + len + (len & 1);
    if (end > b.length) throw new Error('bad webp');
    if (type !== 'EXIF' && type !== 'XMP ') {
      const c = Buffer.from(b.subarray(i, end));
      if (type === 'VP8X') c[8] &= ~0x0c; // EXIF (0x08) and XMP (0x04) flags
      parts.push(c);
    }
    i = end;
  }
  const body = Buffer.concat(parts), head = Buffer.alloc(12);
  head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(body.length + 4, 4); head.write('WEBP', 8, 'latin1');
  return Buffer.concat([head, body]);
}

/** GIF carries no EXIF/GPS; served as-is (first frame decoding needs a re-encoder). */
const stripGif = (b: Buffer) => b;

function copyBackend(): Imager {
  return {
    name: 'copy',
    async render(body) {
      const type = sniff(body);
      if (!type) throw Object.assign(new Error('not a raster image'), { status: 415 });
      const fn = ({ 'image/jpeg': stripJpeg, 'image/png': stripPng, 'image/webp': stripWebp, 'image/gif': stripGif } as Record<string, (b: Buffer) => Buffer>)[type];
      if (!fn) throw Object.assign(new Error(`${type} needs a re-encoder`), { status: 415 });
      return { body: fn(body), type };
    },
  };
}

function vipsBackend(bin: string): Imager {
  const env = { PATH: '/usr/bin:/bin', VIPS_BLOCK_UNTRUSTED: '1', VIPS_CONCURRENCY: '1' };
  return {
    name: 'vips',
    render(body, w) {
      return new Promise((resolve, reject) => {
        const child = execFile(bin, ['thumbnail_source', '[descriptor=0]', '.webp[Q=74,strip]', String(w), '--height', String(w * 2), '--size', 'down'],
          { encoding: 'buffer', maxBuffer: 8 * 1024 * 1024, timeout: 20000, killSignal: 'SIGKILL', env },
          (err, stdout) => {
            if (err || !stdout?.length || sniff(stdout) !== 'image/webp') return reject(Object.assign(new Error('vips could not decode image'), { status: 415 }));
            resolve({ body: stdout, type: 'image/webp' });
          });
        child.stdin!.on('error', () => {});
        child.stdin!.end(body);
      });
    },
  };
}

/** A progressive JPEG is decoded whole, at up to 3 bytes a pixel; other pictures row by row. */
const BIG = 16e6;
export function bigProgressive(b: Buffer) {
  for (let i = 2; b[0] === 0xff && b[1] === 0xd8 && i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) {
    if (b[i + 1] === 0xda) return false;
    if (b[i + 1] === 0xc2) return b.readUInt16BE(i + 5) * b.readUInt16BE(i + 7) > BIG;
  }
  return false;
}

/** sharp in a process of its own (imgworker.ts), started for the first picture
 *  and gone `idle` ms after the last, so its memory is only used while pictures
 *  are converted. Pictures are handed over as temporary files: sending
 *  them as messages holds several copies in memory. It is not given Hibiki's secret (ADR-0013). */
export async function sharpBackend({ idle = 15000 } = {}): Promise<Imager> {
  const jobs = new Map<number, (m: { error?: string; look?: Look }) => void>(), env = { PATH: process.env.PATH, MALLOC_ARENA_MAX: '1', MALLOC_MMAP_THRESHOLD_: '65536', MALLOC_TRIM_THRESHOLD_: '65536' };
  let child: ChildProcess | null = null, n = 0, timer: NodeJS.Timeout | undefined;
  function start() {
    const c = fork(new URL('imgworker' + path.extname(import.meta.url), import.meta.url), { env, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], execArgv: ['--optimize-for-size', '--max-old-space-size=32', '--max-semi-space-size=1'] });
    const end = () => { if (child !== c) return; child = null; for (const j of jobs.values()) j({ error: 'picture process stopped' }); };
    c.on('message', (m: any) => jobs.get(m.id)?.(m)); c.on('exit', end); c.on('error', end);
    return c;
  }
  const stop = () => { const c = child; child = null; c?.kill('SIGKILL'); for (const j of jobs.values()) j({ error: 'picture took too long' }); };
  function ask(file: string, w: number) {
    clearTimeout(timer);
    const c = child ||= start(); c.ref(); c.channel?.ref();
    return new Promise<Look | undefined>((resolve, reject) => {
      const id = ++n, late = setTimeout(stop, 20000);
      jobs.set(id, (m) => {
        clearTimeout(late); jobs.delete(id);
        if (!jobs.size) { child?.unref(); child?.channel?.unref(); timer = setTimeout(stop, idle); timer.unref(); }
        if (!m.error) resolve(m.look); else reject(Object.assign(new Error(m.error), { status: 415 }));
      });
      c.send({ id, file, w }, (e) => { if (e) jobs.get(id)?.({ error: e.message }); });
    });
  }
  async function using<T>(body: Buffer, job: (file: string) => Promise<T>) {
    const file = path.join(os.tmpdir(), 'hibiki-' + randomUUID());
    try { await fsp.writeFile(file, body, { flag: 'wx', mode: 0o600 }); return await job(file); }
    finally { for (const f of [file, file + '.webp']) fsp.rm(f, { force: true }).catch(() => {}); }
  }
  const convert = (body: Buffer, w: number) => using(body, async (file) => { await ask(file, w); return { body: await fsp.readFile(file + '.webp'), type: 'image/webp' }; });
  // Prove the native library runs on this CPU before relying on it.
  await convert(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>'), 2);
  return { name: 'sharp', stop, look: async (body) => (await using(body, (file) => ask(file, 0)))!, running: () => !!child, render: async (body, w) => (bigProgressive(body) ? { body: stripJpeg(body), type: 'image/jpeg' } : convert(body, w)) };
}

/** Pick the best working backend. `prefer` = auto | sharp | vips | copy. */
export async function loadImager(prefer = 'auto', log: Log = () => {}) {
  if (prefer === 'auto' || prefer === 'sharp') {
    try { return await sharpBackend(); }
    catch (e) { log('imaging', `sharp unavailable: ${String(e.message).split('\n')[0]}`); if (prefer === 'sharp') throw e; }
  }
  if (prefer === 'auto' || prefer === 'vips') {
    const bin = VIPS_PATHS.find((p) => fs.existsSync(p));
    if (bin) return vipsBackend(bin);
    if (prefer === 'vips') throw new Error('vips not installed');
    log('imaging', 'libvips not found; serving originals with metadata stripped (install libvips-tools to resize)');
  }
  return copyBackend();
}
