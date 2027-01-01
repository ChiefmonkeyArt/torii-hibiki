// keep.ts — the owner's automatic private groups backups (ADR-0023). Each
// browser has one slot. The browser locks the contents; only the owner's signer
// opens them, so this node keeps bytes it cannot read. GPL-3.0-or-later.
import fs from 'node:fs';
import path from 'node:path';
import { FetchError } from './safefetch.ts';

const ID = /^[0-9a-f]{32}$/, PART = 100000, PARTS = 256, SLOTS = 4;
/** by: the browser that writes this slot. Another one takes it over when it restores. */
interface Head { id: string; by: string; at: number; size: number }
interface Put { do: string; id: string; by: string; take?: boolean; i: number; of: number; part: string }

export function makeKeep(data: string, status = '/var/lib/hibiki-groups-copy.json') {
  const dir = path.join(data, 'private'), coming = new Map<string, { by: string; parts: string[] }>();
  const file = (id: string) => path.join(dir, id + '.json');
  function head(id: string): Head | null {
    try { const f = fs.openSync(file(id), 'r'), b = Buffer.alloc(300); try { fs.readSync(f, b); } finally { fs.closeSync(f); } return JSON.parse(b.toString().split('\n')[0]); } catch { return null; }
  }
  const list = () => { let n: string[] = []; try { n = fs.readdirSync(dir); } catch { /* none yet */ } return n.filter((f) => /^[0-9a-f]{32}\.json$/.test(f)).map((f) => head(f.slice(0, 32))).filter((h) => h !== null).sort((a, b) => b.at - a.at); };
  return {
    act(b: Put) {
      if (b?.do === 'list') { let copy = null; try { copy = JSON.parse(fs.readFileSync(status, 'utf8')); } catch { /* none made on this node yet */ } return { list: list(), copy }; }
      if (!ID.test(b?.id || '')) throw new FetchError('bad backup', 400);
      if (b.do === 'get') { if (!head(b.id)) throw new FetchError('that backup is gone', 404); const t = fs.readFileSync(file(b.id), 'utf8'); return { text: t.slice(t.indexOf('\n') + 1) }; }
      const { id, by, i, of, part } = b, was = head(id);
      if (b.do !== 'put' || !ID.test(by || '') || !Number.isInteger(of) || of < 1 || of > PARTS || typeof part !== 'string' || !part || part.length > PART) throw new FetchError('bad backup', 400);
      if (was && was.by !== by && b.take !== true) throw new FetchError('moved', 409);
      if (i === 0) { coming.clear(); coming.set(id, { by, parts: [] }); } // one at a time
      const c = coming.get(id);
      if (!c || c.by !== by || c.parts.length !== i) throw new FetchError('that backup came in the wrong order', 400);
      c.parts.push(part);
      if (c.parts.length < of) return { ok: true };
      coming.delete(id);
      const text = c.parts.join(''), h: Head = { id, by, at: Math.floor(Date.now() / 1000), size: text.length };
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(file(id) + '.new', JSON.stringify(h) + '\n' + text, { mode: 0o600, flush: true });
      fs.renameSync(file(id) + '.new', file(id)); // whole or not at all
      for (const o of list().slice(SLOTS)) fs.rmSync(file(o.id), { force: true });
      return { ok: true, at: h.at };
    },
  };
}
