// groupcopy.ts — keeps the private groups coordinator safe (ADR-0023). Runs each
// night as the coordinator's own user:
//  1. a copy of its database here, seven kept;
//  2. the same copy, locked, on public Blossom servers, three kept. The lock is
//     made from the coordinator's own key, which the owner keeps in a password
//     manager. A note on public relays, locked too, says where the copies are.
// With no database here (a new server given the saved key), it fetches the
// newest copy instead. GPL-3.0-or-later.
import { DatabaseSync } from 'node:sqlite';
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { finalizeEvent, getPublicKey, verifyEvent, type NostrEvent } from 'nostr-tools/pure';
import { v2 } from 'nostr-tools/nip44';

const SERVERS = 'https://blossom.ditto.pub https://nostr.download https://blossom.data.haus https://blossom.dreamith.to';
const RELAYS = 'wss://relay.ditto.pub wss://relay.nostr.net wss://nos.lol wss://relay.damus.io';
const DB = 'cordn.sqlite', NOTE = 'copies.json', D = 'hibiki/copy', KIND = 30078;
/** of: hash of the database. x: hash of the locked file, which is its name on a server. */
interface Copy { x: string; of: string; at: number; on: string[] }
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex'), now = () => Math.floor(Date.now() / 1000);
const why = (e: unknown) => (e as any)?.cause?.code || (e as Error)?.message || String(e);

export async function groupCopy(env: NodeJS.ProcessEnv, log = (s: string) => console.log(s)) {
  const sk = new Uint8Array(Buffer.from(env.CORDN_SERVER_PRIVATE_KEY || '', 'hex'));
  if (sk.length !== 32) throw new Error('no coordinator key');
  const pk = getPublicKey(sk), self = v2.utils.getConversationKey(sk, pk), lock = Buffer.from(hkdfSync('sha256', sk, '', 'hibiki group copy', 32));
  const servers = (env.COPY_SERVERS || SERVERS).split(' '), relays = (env.COPY_RELAYS || RELAYS).split(' ');

  function seal(raw: Uint8Array) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', lock, iv); return Buffer.concat([iv, c.update(gzipSync(raw)), c.final(), c.getAuthTag()]); }
  function open(b: Buffer) { const c = createDecipheriv('aes-256-gcm', lock, b.subarray(0, 12)); c.setAuthTag(b.subarray(-16)); return gunzipSync(Buffer.concat([c.update(b.subarray(12, -16)), c.final()])); }
  const pass = (t: string, x: string) => 'Nostr ' + Buffer.from(JSON.stringify(finalizeEvent({ kind: 24242, created_at: now() - 5, content: t, tags: [['t', t], ['x', x], ['expiration', String(now() + 900)]] }, sk))).toString('base64');
  async function http(url: string, o: RequestInit = {}) { const r = await fetch(url, { ...o, signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error(`${r.status} ${r.headers.get('x-reason') || ''}`.trim()); return r; }

  /** One question to one relay: an event to keep, or the note to look up. */
  const tell = (url: string, ev?: NostrEvent) => new Promise<NostrEvent | null>((ok, no) => {
    const w = new WebSocket(url), end = (f: () => void) => { clearTimeout(t); f(); try { w.close(); } catch { /* already */ } }, t = setTimeout(() => end(() => no(new Error('no answer'))), 15000);
    let got: NostrEvent | null = null;
    w.onerror = () => end(() => no(new Error('no connection'))); w.onclose = () => end(() => no(new Error('closed')));
    w.onopen = () => w.send(JSON.stringify(ev ? ['EVENT', ev] : ['REQ', 'c', { kinds: [KIND], authors: [pk], '#d': [D], limit: 1 }]));
    w.onmessage = (m) => {
      const [a, , c, d] = JSON.parse(String(m.data));
      if (ev && a === 'OK') end(() => (c ? ok(ev) : no(new Error(d))));
      else if (!ev && a === 'EVENT' && c.pubkey === pk && c.kind === KIND && verifyEvent(c)) got = c;
      else if (!ev && a === 'EOSE') end(() => ok(got));
      else if (!ev && a === 'CLOSED') end(() => no(new Error(c)));
    };
  });
  async function find(): Promise<Copy[]> {
    const r = await Promise.allSettled(relays.map((u) => tell(u))), good = r.filter((x) => x.status === 'fulfilled').map((x) => x.value), best = good.filter((e) => e !== null).sort((a, b) => b.created_at - a.created_at)[0];
    if (best) return JSON.parse(v2.decrypt(best.content, self));
    if (good.length < Math.min(2, relays.length)) throw new Error('the relays did not answer, so nobody can say where the copies are');
    return [];
  }
  const write = (f: string, b: Uint8Array | string, mode = 0o600) => { fs.writeFileSync(f + '.new', b, { flush: true }); fs.chmodSync(f + '.new', mode); fs.renameSync(f + '.new', f); };

  async function load() {
    const list = await find();
    if (!list.length) { log('no copy exists for this key: starting empty'); return; }
    for (const c of list) for (const s of c.on) try {
      const b = Buffer.from(await (await http(`${s}/${c.x}`)).arrayBuffer());
      if (sha(b) !== c.x) throw new Error('damaged');
      write(NOTE, JSON.stringify(list)); write(DB, open(b));
      log(`brought back the copy of ${new Date(c.at * 1000).toISOString()} from ${s}`); return;
    } catch (e) { log(`${s}: ${why(e)}`); }
    throw new Error('the copies could not be read');
  }

  async function save() {
    fs.mkdirSync('backup', { recursive: true }); fs.rmSync('backup/new', { force: true });
    const db = new DatabaseSync(DB); db.exec("PRAGMA busy_timeout = 10000; VACUUM INTO 'backup/new'"); db.close();
    const raw = fs.readFileSync('backup/new'), of = sha(raw);
    fs.renameSync('backup/new', `backup/${new Date().toISOString().slice(0, 10)}.sqlite`);
    for (const f of fs.readdirSync('backup').sort().slice(0, -7)) fs.rmSync('backup/' + f);
    let list: Copy[] = [], on: string[] = [];
    try {
      list = fs.existsSync(NOTE) ? JSON.parse(fs.readFileSync(NOTE, 'utf8')) : await find();
      const last = list[0];
      // Nothing new, and it is still out there: leave it.
      if (last?.of === of) on = (await Promise.all(last.on.map((s) => http(`${s}/${last.x}`, { method: 'HEAD' }).then(() => s, () => '')))).filter(Boolean);
      if (on.length < 2) {
        const b = seal(raw), x = sha(b);
        on = (await Promise.all(servers.map((s) => http(`${s}/upload`, { method: 'PUT', headers: { authorization: pass('upload', x), 'content-type': 'application/octet-stream', 'x-sha-256': x }, body: b }).then(() => s, (e) => { log(`${s}: ${why(e)}`); return ''; })))).filter(Boolean);
        if (!on.length) throw new Error('no server took the copy');
        list = [{ x, of, at: now(), on }, ...list];
      } else list = [{ ...last, on }, ...list.slice(1)];
      const keep = list.slice(0, 3), ev = finalizeEvent({ kind: KIND, created_at: now(), tags: [['d', D]], content: v2.encrypt(JSON.stringify(keep), self) }, sk);
      const told = (await Promise.allSettled(relays.map((u) => tell(u, ev)))).filter((r) => r.status === 'fulfilled').length;
      write(NOTE, JSON.stringify(told ? keep : list));
      if (!told) throw new Error('no relay took the note');
      for (const c of list.slice(3)) await Promise.all(c.on.map((s) => http(`${s}/${c.x}`, { method: 'DELETE', headers: { authorization: pass('delete', c.x) } }).catch(() => {})));
      log(`copied to ${on.length} servers, noted on ${told} relays`);
    } catch (e) { on = []; log('the copy away from this server did not work: ' + why(e)); }
    write('status.json', JSON.stringify({ at: now(), on: on.length }), 0o644); // install.sh puts this where Hibiki can read it
  }
  await (fs.existsSync(DB) ? save() : load());
}
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  process.chdir(process.env.STATE_DIRECTORY || '.');
  groupCopy(process.env).then(() => process.exit(0), (e) => { console.error(why(e)); process.exit(1); });
}
