// Hibiki's side of White Noise groups (Marmot, ADR-0026): join a group a friend
// made in the White Noise app, read it and write in it. The encryption and the
// rules of the group are marmot-ts; here is when to ask the relays and when to
// ask the signer. Everything runs one at a time. GPL-3.0-or-later.
import { MarmotClient, createApplicationMessageIntent, createChatRumor, getGroupMemberPubkeys, type MarmotDatabase, type MarmotGroup } from '@internet-privacy/marmot-ts';
// The list of people inside an invite: the toolkit reads it but does not export the reader.
import { ratchetTreeFromExtension } from '../../service/node_modules/@internet-privacy/marmot-ts/dist/vendor/ts-mls/groupInfo.js';
import { getEventHash, type NostrEvent } from 'nostr-tools/pure';
import type { Disk } from '../cordn/disk.ts';
import type { Call, Signer } from '../cordn/link.ts';
import { shown, type Row } from '../cordn/shown.ts';

interface On { at: number; id: string }
interface Invite { id: string; at: number; gid: string; name: string; about: string; people: string[]; by: string[] }
interface Sub { relays: string[]; filter: any; next(e: NostrEvent): void; had: Set<string>; from: number }

const MAIL = 1059, DAY = 86400, TRIES = 12, KEEP = 500;
// A sealed invite carries the whole group: 4,868 characters for the smallest one measured, where private messages stayed under 4,200.
const SMALL = 4500;
/** Used when someone has no list of inbox relays yet: several, run by different people. */
const INBOX = ['wss://relay.ditto.pub', 'wss://nos.lol', 'wss://nostr.data.haus'];
const hex = (b: Uint8Array) => [...b].map((y) => y.toString(16).padStart(2, '0')).join('');
const sec = () => Math.floor(Date.now() / 1000);

export function makeNoise(x: { owner: string; signer(): Promise<Signer>; call: Call; disk: Disk; db(): MarmotDatabase }) {
  const me = x.owner, disk = x.disk, subs = new Set<Sub>();
  let tail: Promise<unknown> = Promise.resolve(), client: MarmotClient | null = null;
  const lock = <T>(f: () => Promise<T>): Promise<T> => { const r = tail.then(f); tail = r.catch(() => {}); return r; };

  async function read(relays: string[], filter: any, quick = false): Promise<NostrEvent[]> {
    const r = await x.call('marmot/read', { relays, filter, quick });
    if (r.down.length >= relays.length) throw new Error('the relays this group uses are not answering');
    return r.events;
  }
  const network: any = {
    async publish(relays: string[], ev: NostrEvent) {
      const r: any[] = await x.call('marmot/send', { relays, ev: { id: ev.id, pubkey: ev.pubkey, created_at: ev.created_at, kind: ev.kind, tags: ev.tags, content: ev.content, sig: ev.sig } });
      return Object.fromEntries(relays.map((u) => [u, r.find((a) => a.from === u) || { from: u, ok: false, message: 'this relay cannot be used' }]));
    },
    request: async (relays: string[], f: any) => (await Promise.all([f].flat().map((y) => read(relays, y)))).flat(),
    // Nothing is pushed to this page: an open subscription is read again whenever Hibiki asks for news.
    subscription: (relays: string[], f: any) => ({ subscribe: (o: any) => { const s: Sub = { relays, filter: [f].flat()[0], next: (e) => o.next?.(e), had: new Set(), from: [f].flat()[0].since || sec() }; subs.add(s); return { unsubscribe() { subs.delete(s); } }; } }),
    getUserInboxRelays: async () => (await x.call('marmot/relays', {})).inbox,
  };
  const on = () => disk.get<On>('on');
  async function open() {
    if (client) return client;
    const o = await on(); if (!o) throw new Error('turn on White Noise first');
    const ask = async () => x.signer();
    client = new MarmotClient({ clientId: o.id, database: x.db(), network, signer: {
      getPublicKey: async () => me,
      signEvent: async (t: any) => (await ask()).signEvent({ kind: t.kind, created_at: t.created_at, tags: t.tags, content: t.content }),
      nip44: { encrypt: async (p: string, s: string) => (await ask()).nip44.encrypt(p, s), decrypt: async (p: string, s: string) => (await ask()).nip44.decrypt(p, s) },
    } as any });
    client.invites.on('error', () => {}); // most sealed mail is not an invite
    await client.groups.loadAll();
    return client;
  }
  const loaded = async () => ((await on()) ? [...(await open()).groups.loaded] : []);
  const find = async (gid: string) => { const g = (await loaded()).find((y) => y.idStr === gid); if (!g) throw new Error('that group is not in this browser'); return g; };
  const alive = (g: MarmotGroup) => g.status === 'active' && getGroupMemberPubkeys(g.state).includes(me);

  /** Reads what is new. The first time for each group, that is everything since the last visit. */
  async function pull(gid?: string) {
    const gs = (await loaded()).filter((g) => alive(g) && (!gid || g.idStr === gid));
    await Promise.all(gs.map(async (g) => { if (!client!.groups.isLive(g.id)) await client!.groups.connect(g.id, { timeout: 15000 } as any).catch(() => {}); }));
    let bad: Error | null = null;
    const ids = gs.map((g) => g.groupData?.nostrGroupId && hex(g.groupData.nostrGroupId));
    await Promise.all([...subs].filter((s) => !gid || ids.includes(s.filter['#h']?.[0])).map(async (s) => {
      try {
        const t = sec(), evs = (await read(s.relays, { ...s.filter, since: Math.max(0, s.from - 600) }, true)).filter((e) => !s.had.has(e.id)).sort((a, b) => a.created_at - b.created_at);
        for (const e of evs) { s.had.add(e.id); s.next(e); }
        s.from = t;
      } catch (e) { bad = e as Error; }
    }));
    await new Promise((r) => setTimeout(r, 120)); // the group takes them in turn; what is late shows at the next look
    for (const g of gs) if ((await disk.get<string[]>('stale'))?.includes(g.idStr)) await renew(g).catch((e) => { bad = e; });
    if (bad) throw bad;
  }
  let pulling: Promise<unknown> | null = null;
  const sync = (gid?: string) => pulling || (pulling = lock(() => pull(gid)).finally(() => { pulling = null; }));
  /** After a backup is put back the old copy takes new keys before it writes, so it never repeats itself. */
  async function renew(g: MarmotGroup) {
    await g.selfUpdate();
    await disk.put({ stale: ((await disk.get<string[]>('stale')) || []).filter((i) => i !== g.idStr) });
  }

  const rows = async (g: MarmotGroup, limit: number): Promise<Row[]> => (await g.database.messages.query({ kinds: [5, 7, 9, 1009, 1010, 1111, 1200], limit } as any)).reverse().map((m) => ({ c: 0, at: m.createdAt, pk: m.pubkey, id: m.id, kind: m.kind, tags: m.tags, content: m.content })).sort((a, b) => a.at - b.at || +[5, 7, 1010].includes(a.kind) - +[5, 7, 1010].includes(b.kind)); // a like may share its message's second
  /** What Hibiki cannot show yet says so, instead of leaving a hole. */
  const said = (list: Row[]) => shown(list.filter((r) => r.kind !== 1009 && r.kind !== 1200).map((r) => (r.kind === 9 && r.tags.some((t) => t[0] === 'imeta') ? { ...r, content: [r.content, '[A photo or file. Open it in White Noise.]'].filter(Boolean).join('\n') } : r)), me);
  async function view(g: MarmotGroup) {
    const d = g.groupData, people = getGroupMemberPubkeys(g.state), list = said(await rows(g, 120)), last = list[list.length - 1], seen = ((await disk.get<Record<string, number>>('seen')) || {})[g.idStr] || 0;
    return { k: 'p/' + g.idStr, id: g.idStr, net: 'wn', priv: true, mine: true, name: d?.name || 'White Noise group', about: d?.description || '', n: new Set(people).size, on: alive(g) ? 'yes' : 'gone', admin: false, lost: false, wait: [], asks: [], relays: d?.relays || [],
      un: list.filter((i) => i.pubkey !== me && i.created_at > seen).length, last: last ? { at: last.created_at, pk: last.pubkey, text: last.content.slice(0, 120) || 'A message Hibiki cannot show yet' } : { at: seen, pk: '', text: 'Private group' } };
  }
  const list = async () => (await disk.get<Invite[]>('invites')) || [];
  async function home() {
    return { ready: !!(await on()), groups: await Promise.all((await loaded()).map(view)), invites: await list(), other: (await disk.get<number>('other')) || 0 };
  }

  async function turnOn() {
    const { inbox, outbox } = await x.call('marmot/relays', {});
    let mail = inbox;
    if (!mail.length) {
      mail = INBOX;
      await network.publish(mail, await (await x.signer()).signEvent({ kind: 10050, created_at: sec(), tags: mail.map((r: string) => ['relay', r]), content: '' }));
    }
    if (!(await on())) await disk.put({ on: { at: sec(), id: hex(crypto.getRandomValues(new Uint8Array(32))) } satisfies On });
    try { await (await open()).keyPackages.ensurePublished({ relays: [...new Set([...outbox, ...mail])].slice(0, 8) as string[] }); }
    catch (e) { if (!(await loaded()).length) { client = null; await disk.put({ on: undefined }); } throw e; }
  }

  /** Looks for invites. Each sealed letter costs the signer two unlocks, so one is opened once, and only if it is big enough to be an invite. */
  async function check() {
    const o = await on(); if (!o) return;
    const c = await open(), { inbox } = await x.call('marmot/relays', {}), tried = new Set((await disk.get<string[]>('tried')) || []);
    if (!inbox.length) return;
    const mail = (await read(inbox, { kinds: [MAIL], '#p': [me], since: o.at - 2 * DAY })).filter((e) => e.content.length >= SMALL && !tried.has(e.id)).sort((a, b) => b.created_at - a.created_at);
    for (const e of mail.slice(0, TRIES)) {
      await c.invites.ingestEvent(e).catch(() => {});
      tried.add(e.id); await disk.put({ tried: [...tried].slice(-KEEP) });
      await c.invites.decryptGiftWrap(e.id).catch(() => null);
    }
    const had = await list(), out: Invite[] = []; let other = 0;
    for (const i of await c.invites.getUnread()) {
      const before = had.find((y) => y.id === i.id); if (before) { out.push(before); continue; }
      const p = await c.previewWelcome(i);
      if (!p.group || !p.groupId) { other++; continue; } // made for another app with the same key
      const info = await c.readInviteGroupInfo(i), people = new Set<string>();
      try { for (const n of (info && ratchetTreeFromExtension(info as any)) || []) { const id = (n as any)?.leaf?.credential?.identity; if (id?.length === 32) people.add(hex(id)); } } catch { /* an invite without its list still works */ }
      out.push({ id: i.id, at: i.created_at, gid: p.groupId, name: p.group.name || 'White Noise group', about: p.group.description, people: [...people], by: [i.pubkey] });
    }
    await disk.put({ invites: out, other });
  }
  async function answer(id: string, yes: boolean) {
    const c = await open(), rumor = (await c.invites.getUnread()).find((i) => i.id === id), rest = (await list()).filter((i) => i.id !== id);
    if (!rumor) throw new Error('that invite is gone');
    if (!yes) { await c.invites.markAsRead(id); await disk.put({ invites: rest }); return ''; }
    const { group } = await c.joinGroupFromWelcome({ welcomeRumor: rumor });
    await c.invites.markAsRead(id).catch(() => {});
    await disk.put({ invites: rest, seen: { ...(await disk.get<Record<string, number>>('seen')), [group.idStr]: sec() } });
    await pull(group.idStr).catch(() => {});
    return group.idStr;
  }
  async function send(gid: string, kind: number, content: string, tags: string[][]) {
    const g = await find(gid);
    if (!alive(g)) throw new Error('you are no longer in this group');
    if ((await disk.get<string[]>('stale'))?.includes(gid)) { await pull(gid); if ((await disk.get<string[]>('stale'))?.includes(gid)) throw new Error('still catching up with this group'); }
    // White Noise marks the message you answer with an e tag.
    const t = kind === 9 ? tags.map((y) => (y[0] === 'q' ? ['e', y[1], '', 'reply'] : y)) : tags;
    const chat: any = createChatRumor({ pubkey: me, content, tags: t }), rumor = kind === 9 ? chat : { ...chat, kind, tags: t };
    if (kind !== 9) rumor.id = getEventHash(rumor);
    await (await open()).groups.send(g.id, createApplicationMessageIntent(rumor));
  }

  return {
    home, sync,
    turnOn: () => lock(turnOn), check: () => lock(check),
    answer: (id: string, yes: boolean) => lock(() => answer(id, yes)),
    send: (gid: string, kind: number, content: string, tags: string[][]) => lock(() => send(gid, kind, content, tags)),
    async room(gid: string, n = 80, see = false) {
      const g = await find(gid), l = said(await rows(g, n * 2 + 1));
      if (see) await disk.put({ seen: { ...(await disk.get<Record<string, number>>('seen')), [gid]: sec() } });
      return { g: await view(g), items: l.slice(-n), more: l.length > n, people: [...new Set(getGroupMemberPubkeys(g.state))], admins: g.groupData?.adminPubkeys || [], unsure: [] };
    },
    /** Leaving tells the group; a copy you were already removed from is only deleted. */
    leave: (gid: string) => lock(async () => { const g = await find(gid), c = await open(); alive(g) ? await c.groups.leave(g.id) : await c.groups.destroy(g.id); }),
    /** Around a backup: nothing else runs, and after one is put back everything is opened afresh. */
    still: <T>(f: () => Promise<T>) => lock(f),
    async reopen(gids: string[]) { client?.dispose(); client = null; subs.clear(); await disk.put({ stale: gids }); },
  };
}
export type Noise = ReturnType<typeof makeNoise>;
