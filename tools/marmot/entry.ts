// What web/marmot.js gives the trusted shell: an answer for each thing the feed
// page may ask of White Noise groups (ADR-0026). As with private groups, the
// feed page never holds a key and sending needs a real press.
import { memoryDatabase } from '@internet-privacy/marmot-ts';
import { indexedDBDatabase } from '@internet-privacy/marmot-ts/databases/indexeddb';
import { openDisk } from '../cordn/disk.ts';
import type { Call, Signer } from '../cordn/link.ts';
import { makeNoise } from './engine.ts';
import { pack, unpack } from './backup.ts';

interface Shell { owner: string; call: Call; signer(): Promise<Signer>; allow(title: string, body: string, yes: string): Promise<void>; pressed(): boolean; save(name: string, text: string): void }
const HEX = /^[0-9a-f]{64}$/;
const text = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);

function open(x: Shell) {
  const name = 'hibiki-noise-' + x.owner.slice(0, 16), disk = openDisk(name), e = makeNoise({ ...x, disk, db: () => indexedDBDatabase({ prefix: name + '-g' }) });
  const faces: Record<string, any> = {}, asked = new Map<string, number>(), ties: Record<string, any> = {};
  let checked = 0, synced = 0;
  // The keys of a group move with every message, so only one open tab may use them.
  let mine: Promise<boolean> | null = null;
  const only = () => mine || (mine = new Promise<boolean>((ok) => { if (!navigator.locks) return ok(true); navigator.locks.request(name, { ifAvailable: true }, (l) => { ok(!!l); return l ? new Promise(() => {}) : undefined; }).catch(() => ok(false)); }).then((y) => { if (!y) mine = null; return y; }));
  async function named(list: string[]) {
    const want = [...new Set(list)].filter((p) => Date.now() - (asked.get(p) || 0) > 600000).slice(0, 200);
    if (want.length) { for (const p of want) asked.set(p, Date.now()); try { Object.assign(faces, await x.call('cordn/cards', { pks: want })); } catch { for (const p of want) asked.delete(p); } }
    return Object.fromEntries(list.filter((p) => faces[p]).map((p) => [p, faces[p]]));
  }
  async function home() {
    const h = await e.home();
    // Who is inviting: the same labels and trust number as the invite list (ADR-0025).
    for (const i of h.invites) if (!ties[i.by[0]] || ties[i.by[0]].trust == null) try { const r: any[] = await x.call('cordn/people?q=' + i.by[0], null), p = r.find((y) => y.pk === i.by[0]); if (p) ties[i.by[0]] = { you: p.you, back: p.back, trust: p.trust }; } catch { /* asked again next time */ }
    return { ...h, invites: h.invites.map((i) => ({ ...i, net: 'wn', tie: ties[i.by[0]] || null })), profiles: await named([...h.groups.map((g) => g.last.pk).filter(Boolean), ...h.invites.flatMap((i) => [...i.by, ...i.people.slice(0, 6)])]) };
  }
  const quiet = (p: Promise<unknown>) => p.then(() => '', (err) => (err as Error).message);
  return async function act(d: any): Promise<unknown> {
    if (!(await only())) { if (['home', 'sync', 'check'].includes(d.op)) return { ready: false, busy: true, groups: [], invites: [], other: 0, profiles: {} }; throw new Error('White Noise chats are open in another Hibiki tab. Use that one, or close it.'); }
    const gid = text(d.gid, 128), go = (title: string, body = '', yes = 'Continue') => x.allow(title, body, yes);
    switch (d.op) {
      case 'home': return home();
      case 'sync': { const why = Date.now() - synced > 3000 ? await quiet(e.sync()) : ''; synced = Date.now(); return { ...(await home()), why }; }
      case 'check': {
        if (!(d.now && x.pressed()) && Date.now() - checked < 3600000) return home();
        checked = Date.now(); await e.check(); return home();
      }
      case 'on': await go('Turn on White Noise groups?', 'Hibiki makes a chat key in this browser.', 'Turn on'); await e.turnOn(); return home();
      case 'answer': await go(d.yes ? 'Join this White Noise group?' : 'Decline this invite?', '', d.yes ? 'Join' : 'Decline'); return { gid: await e.answer(String(d.id), d.yes === true), ...(await home()) };
      case 'forget': await go('Leave this White Noise group?', '', 'Leave'); await e.leave(gid); return home();
      case 'room': {
        const why = d.still ? '' : await quiet(e.sync(gid)), r = await e.room(gid, Math.min(5000, Number(d.n) || 80), d.see === true);
        return { ...r, why, profiles: await named([...r.people, ...r.items.map((i) => i.pubkey).filter((p) => HEX.test(p))]) };
      }
      case 'send': {
        const kind = d.kind === 7 ? 7 : 9, content = text(d.content, kind === 7 ? 24 : 8000), tags = (Array.isArray(d.tags) ? d.tags : []).filter((t: any) => Array.isArray(t) && ['q', 'e', 'p', 'k'].includes(t[0]) && t.every((v) => typeof v === 'string' && v.length < 200)).slice(0, 6);
        if (!content) throw new Error('nothing to send');
        await go('Send to this White Noise group?', content, 'Send'); await e.send(gid, kind, content, tags); return { ok: true };
      }
      case 'backup': await go('Save a backup?', 'It is locked to your own key.', 'Save'); x.save('hibiki-white-noise-' + new Date().toISOString().slice(0, 10) + '.json', await e.still(async () => pack(name, disk, x.owner, await x.signer()))); return home();
      case 'restore': { await go('Put a backup back?', 'Your signer opens it.', 'Restore'); const gids = await unpack(String(d.text), name, disk, x.owner, await x.signer(), e); return { n: gids.length, ...(await home()) }; }
    }
    throw new Error('not allowed');
  };
}
(globalThis as any).HibikiMarmot = { open, engine: makeNoise, memory: memoryDatabase };
