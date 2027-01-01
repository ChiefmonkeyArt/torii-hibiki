// A backup of White Noise groups: every table marmot-ts keeps in this browser,
// packed and locked with a key only the owner's signer opens. GPL-3.0-or-later.
import type { Signer } from '../cordn/link.ts';
import type { Disk } from '../cordn/disk.ts';
import type { Noise } from './engine.ts';

interface Table { name: string; path: string | null; multi: [string, string | string[], boolean][]; rows: [unknown, unknown][] }
interface All { small: Record<string, unknown>; bases: Base[] }
interface Base { name: string; version: number; tables: Table[] }
const wait = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const b64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
const raw = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const aes = (k: Uint8Array, use: KeyUsage) => crypto.subtle.importKey('raw', k as BufferSource, 'AES-GCM', false, [use]);
const pipe = async (b: Uint8Array, s: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(s)).arrayBuffer());
// The tables hold bytes, which JSON does not.
const text = (v: unknown) => JSON.stringify(v, (_, y) => (y instanceof Uint8Array ? { $b: b64(y) } : typeof y === 'bigint' ? { $n: String(y) } : y));
const value = (s: string) => JSON.parse(s, (_, y) => (y && typeof y.$b === 'string' ? raw(y.$b) : y && typeof y.$n === 'string' ? BigInt(y.$n) : y));
const ours = async (name: string) => (await indexedDB.databases()).map((d) => d.name || '').filter((n) => n.startsWith(name + '-g:'));

async function dump(name: string): Promise<Base> {
  const db = await wait(indexedDB.open(name));
  try {
    const tables: Table[] = [];
    for (const t of db.objectStoreNames) {
      const s = db.transaction(t).objectStore(t), [keys, rows] = await Promise.all([wait(s.getAllKeys()), wait(s.getAll())]);
      tables.push({ name: t, path: s.keyPath as string | null, multi: [...s.indexNames].map((i) => { const y = s.index(i); return [i, y.keyPath as string, y.multiEntry]; }), rows: keys.map((k, i) => [k, rows[i]]) });
    }
    return { name, version: db.version, tables };
  } finally { db.close(); }
}
async function load(b: Base) {
  const gone = indexedDB.deleteDatabase(b.name); await new Promise<void>((ok, no) => { gone.onsuccess = () => ok(); gone.onerror = gone.onblocked = () => no(new Error('this browser is still using those chats. Reload the page and try again')); });
  const r = indexedDB.open(b.name, b.version);
  r.onupgradeneeded = () => { for (const t of b.tables) { const s = r.result.createObjectStore(t.name, t.path === null ? undefined : { keyPath: t.path }); for (const [n, p, m] of t.multi) s.createIndex(n, p, { multiEntry: m }); } };
  const db = await wait(r), names = b.tables.map((t) => t.name);
  try {
    const tx = db.transaction(names, 'readwrite', { durability: 'strict' });
    for (const t of b.tables) for (const [k, v] of t.rows) t.path === null ? tx.objectStore(t.name).put(v, k as IDBValidKey) : tx.objectStore(t.name).put(v);
    await new Promise<void>((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => no(tx.error); });
  } finally { db.close(); }
}

export async function pack(name: string, disk: Disk, me: string, signer: Signer) {
  const key = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12)), lock = await signer.nip44.encrypt(me, b64(key));
  const all: All = { small: Object.fromEntries(await Promise.all((await disk.keys()).map(async (k) => [k, await disk.get(k)]))), bases: await Promise.all((await ours(name)).map(dump)) };
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(key, 'encrypt'), (await pipe(new TextEncoder().encode(text(all)), new CompressionStream('gzip'))) as BufferSource));
  return JSON.stringify({ hibiki: 'white noise groups', v: 1, pk: me, at: Math.floor(Date.now() / 1000), key: lock, iv: b64(iv), data: b64(data) });
}
/** Puts a backup back, but never over chats this browser already has. */
export async function unpack(file: string, name: string, disk: Disk, me: string, signer: Signer, e: Noise) {
  let f: any; try { f = JSON.parse(file); } catch { /* said below */ }
  if (f?.hibiki !== 'white noise groups' || f.v !== 1) throw new Error('that is not a Hibiki backup of White Noise groups');
  if (f.pk !== me) throw new Error('that backup belongs to another key');
  if ((await e.home()).groups.length) throw new Error('this browser already has White Noise groups. Leave them first, or use another browser');
  const key = raw(await signer.nip44.decrypt(me, f.key));
  const all: All = value(new TextDecoder().decode(await pipe(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw(f.iv) as BufferSource }, await aes(key, 'decrypt'), raw(f.data) as BufferSource)), new DecompressionStream('gzip'))));
  if (!all.small?.on || !Array.isArray(all.bases) || !all.bases.every((b) => b.name.startsWith(name + '-g:'))) throw new Error('that backup is damaged');
  await e.still(async () => { await e.reopen([]); for (const b of all.bases) await load(b); await disk.put(all.small); await e.reopen(all.bases.flatMap((b) => b.tables.find((t) => t.name === 'groups')?.rows.map((r) => String(r[0])) || [])); });
  await e.sync().catch(() => {});
  return (await e.home()).groups;
}
