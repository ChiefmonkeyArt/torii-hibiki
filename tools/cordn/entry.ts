// What web/cordn.js gives the trusted shell: an answer for each thing the feed
// page may ask of private groups (ADR-0022). The feed page never holds a key,
// and whatever changes or sends something needs a real press, as elsewhere.
import { makeEngine } from './engine.ts';
import { openDisk } from './disk.ts';
import type { Call, Signer } from './link.ts';

interface Shell { owner: string; coord: string; relays: string[]; call: Call; signer(): Promise<Signer>; allow(title: string, body: string, yes: string): Promise<void>; pressed(): boolean; save(name: string, text: string): void }
const HEX = /^[0-9a-f]{64}$/;
const text = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
const pks = (v: unknown) => (Array.isArray(v) ? v : []).filter((p) => HEX.test(p)).slice(0, 50) as string[];

function open(x: Shell) {
  const e = makeEngine({ ...x, disk: openDisk('hibiki-private-' + x.owner.slice(0, 16)) });
  const faces: Record<string, any> = {}, asked = new Map<string, number>();
  let synced = 0, checked = 0, knocked = 0, bad = '', timer: any = 0, kept: { list: any[]; copy: any } | null = null;
  // Backups go to the node by themselves (ADR-0023), a moment after something changed.
  const later = () => { clearTimeout(timer); timer = setTimeout(() => e.keep().then(() => { bad = ''; }, (err) => { bad = (err as Error).message; }), 1500); };
  async function onNode() { if (!kept) try { const k = await x.call('cordn/keep', { do: 'list' }); await e.moved(k.list); kept = k; } catch { /* asked again next time */ } return kept; }
  /** Names and pictures, from the node. Someone it has just met is asked about again a little later. */
  async function named(list: string[]) {
    const want = [...new Set(list)].filter((p) => Date.now() - (asked.get(p) || 0) > 600000).slice(0, 200);
    if (want.length) { for (const p of want) asked.set(p, Date.now()); try { Object.assign(faces, await x.call('cordn/cards', { pks: want })); } catch { for (const p of want) asked.delete(p); } }
    return Object.fromEntries(list.filter((p) => faces[p]).map((p) => [p, faces[p]]));
  }
  async function home() {
    const k = await onNode(), h = await e.home(); later();
    return { ...h, bad: h.due ? bad : '', copy: k?.copy || null, kept: h.groups.length && !h.moved ? null : k?.list[0] || null, profiles: await named([...h.groups.flatMap((g) => [g.last.pk, ...g.wait, ...g.asks]).filter(Boolean), ...h.invites.flatMap((i) => [...i.by, ...i.people.slice(0, 6)])]) };
  }
  const quiet = (p: Promise<unknown>) => p.then(() => '', (err) => (err as Error).message);
  return async function act(d: any): Promise<unknown> {
    const gid = text(d.gid, 64), go = (title: string, body = '', yes = 'Continue') => x.allow(title, body, yes);
    switch (d.op) {
      case 'home': return home();
      case 'sync': { // everything new. Invites need the signer, so at most once an hour unless asked for
        const why = Date.now() - synced > 3000 && (await e.home()).groups.length ? await quiet(e.sync()) : ''; synced = Date.now();
        if (Date.now() - knocked > 60000) { knocked = Date.now(); await quiet(e.door()); }
        return { ...(await home()), why };
      }
      case 'check': {
        if (!(d.now && x.pressed()) && Date.now() - checked < 3600000) return home();
        checked = Date.now(); await e.check(); return home();
      }
      case 'on': await go('Turn on private groups?', 'Hibiki makes a chat key in this browser.', 'Turn on'); await e.turnOn(); return home();
      case 'find': {
        const people: any[] = HEX.test(d.q) ? [{ pk: d.q, ...(await named([d.q]))[d.q] }] : await x.call('cordn/people?q=' + encodeURIComponent(text(d.q, 80)), null), ready = await e.ready(people.map((p) => p.pk));
        return { people: people.filter((p) => p.pk !== x.owner).map((p) => ({ ...p, ready: ready.includes(p.pk) })) };
      }
      case 'create': { const name = text(d.name, 80); if (!name) throw new Error('Give the group a name.'); await go('Create a private group?', name, 'Create'); const r = await e.create(name, text(d.about, 400), pks(d.pks)); return { ...(await home()), ...r }; }
      case 'invite': await go('Invite to this private group?', pks(d.pks).length + ' chosen', 'Invite'); return { late: await e.invite(gid, pks(d.pks)), ...(await home()) };
      case 'unask': await e.unask(gid, String(d.pk)); return home();
      case 'link': return { link: e.link(gid) };
      case 'remove': await go('Remove from this private group?', faces[d.pk]?.name || d.pk, 'Remove'); await e.remove(gid, String(d.pk)); return home();
      case 'answer': await go(d.yes ? 'Join this private group?' : 'Decline this invite?', '', d.yes ? 'Join' : 'Decline'); return { gid: await e.answer(String(d.id), d.yes === true), ...(await home()) };
      case 'forget': await go('Delete this chat from this browser?', '', 'Delete'); await e.forget(gid); return home();
      case 'room': {
        const why = d.still ? '' : await quiet(e.sync(gid)), r = await e.room(gid, Math.min(5000, Number(d.n) || 80), d.see === true);
        return { ...r, why, profiles: await named([...r.people, ...r.items.flatMap((i) => [i.pubkey, i.who].filter((p) => HEX.test(p)))]) };
      }
      case 'send': {
        const kind = d.kind === 7 ? 7 : 9, content = text(d.content, kind === 7 ? 24 : 8000), tags = (Array.isArray(d.tags) ? d.tags : []).filter((t: any) => Array.isArray(t) && ['q', 'e', 'p', 'k'].includes(t[0]) && t.every((v) => typeof v === 'string' && v.length < 200)).slice(0, 6);
        if (!content) throw new Error('nothing to send');
        await go('Send to this private group?', content, 'Send'); await e.send(gid, kind, content, tags); return { ok: true };
      }
      case 'backup': await go('Save a backup?', 'It is locked to your own key.', 'Save'); x.save('hibiki-private-groups-' + new Date().toISOString().slice(0, 10) + '.json', await e.backup()); return home();
      case 'auto': await go('Turn on automatic backups?', 'Your signer locks the backup key once.', 'Turn on'); await e.arm(); return home();
      case 'back': { const k = (await onNode())?.list[0]; if (!k) throw new Error('there is no backup on your node'); await go('Bring your private chats to this browser?', 'The browser they came from stops using them.', 'Bring them back'); const n = await e.restore((await x.call('cordn/keep', { do: 'get', id: k.id })).text, k.id); await quiet(e.keep()); kept = null; return { ...(await home()), n }; }
      case 'restore': { await go('Put a backup back?', 'Your signer opens it.', 'Restore'); const n = await e.restore(String(d.text)); return { n, ...(await home()) }; }
    }
    throw new Error('not allowed');
  };
}
(globalThis as any).HibikiCordn = { open, engine: makeEngine };
