// signerhop.ts — carries sealed NIP-46 messages between the owner's browser
// and their remote signer (ADR-0008), so relays see this server and never the
// browser. A session is a short-lived in-memory mailbox for one connection key.
// Contents stay NIP-44 encrypted end to end; the node checks envelopes only.
// Pairing happens before sign-in, so everything here is bounded.
import { RelayPool } from 'applesauce-relay';
import { cleanRelays, clean, valid } from './nwc.ts';
import { FetchError, safeLookup } from './safefetch.ts';
import type { NostrEvent } from './types.ts';

type Connect = (relays: string[], pk: string, onEvent: (ev: NostrEvent) => void) => { ready: Promise<unknown>; send(ev: NostrEvent): Promise<unknown>; close(): void };
/** One connection key's mailbox. */
interface Session { pk: string; ip: string; owner: boolean; evs: { n: number; ev: NostrEvent }[]; ids: Set<string>; n: number; sent: number; wake: (() => void) | null; conn: ReturnType<Connect>; timer?: NodeJS.Timeout }

const HEX64 = /^[0-9a-f]{64}$/, KIND = 24133;
const TTL = 5 * 60000, MAX_LEN = 65536, OPEN = 12, OWNER = 8, PER_IP = 4;

export function checkSignerEvent(ev: NostrEvent | null, pk: string, now = Math.floor(Date.now() / 1000)) {
  if (!ev || typeof ev !== 'object' || Array.isArray(ev) || ev.kind !== KIND) return 'not a signer message';
  if (ev.pubkey !== pk) return 'wrong connection key';
  if (!Array.isArray(ev.tags) || ev.tags.length !== 1 || ev.tags[0]?.[0] !== 'p' || !HEX64.test(ev.tags[0][1] || '')) return 'bad signer key';
  if (typeof ev.content !== 'string' || !ev.content || ev.content.length > MAX_LEN) return 'bad content';
  if (!Number.isInteger(ev.created_at) || Math.abs(now - ev.created_at) > 600) return 'check the clock on this device';
  return valid(ev) ? '' : 'bad signature';
}
/** One address per IPv4 host or IPv6 /64, which is what one visitor gets. */
export const visitor = (ip: string) => ip.includes(':') && !ip.includes('.') ? ip.split(':').slice(0, 4).join(':') : ip;

/** Its own relay pool per session, so closing a session closes its connections. */
export const connectRelays: Connect = (relays, pk, onEvent) => connectKind(KIND, relays, pk, onEvent);
export function connectKind(kind: number, relays: string[], pk: string, onEvent: (ev: NostrEvent) => void): ReturnType<Connect> {
  const pool = new RelayPool(), subs: { unsubscribe(): void }[] = [], since = Math.floor(Date.now() / 1000) - 30;
  let closed = false;
  const up = relays.map(async (url) => {
    await new Promise<void>((ok, no) => safeLookup(new URL(url).hostname, {}, (e) => (e ? no(e) : ok())));
    if (closed) throw new Error('closed');
    await new Promise<void>((ok, no) => subs.push(pool.relay(url).subscription([{ kinds: [kind], '#p': [pk], since }], { reconnect: { count: Infinity, delay: 1000 }, resubscribe: 3 })
      .subscribe({ next: (m) => { if (m === 'EOSE') ok(); else if (m?.kind) onEvent(m); }, error: no, complete: () => no(new Error('closed')) })));
    return url;
  });
  const ready = Promise.any(up);
  ready.catch(() => {});
  return {
    ready,
    // Resolves on the first relay that accepts; the others carry on.
    send: (ev) => Promise.any(up.map(async (u) => {
      const [a] = await pool.publish([await u], ev, { timeout: 8000 });
      if (!a?.ok) throw new Error(a?.message || 'refused');
    })),
    close() { closed = true; for (const s of subs) s.unsubscribe(); pool.close(); },
  };
}

const within = <T>(p: Promise<T>, ms: number, why: string) => {
  let t: NodeJS.Timeout;
  return Promise.race([p, new Promise<never>((_, no) => { t = setTimeout(() => no(new Error(why)), ms); })])
    .catch(() => { throw new FetchError(why, 502); }).finally(() => clearTimeout(t));
};

/** `kind`, `check` and `max` let private groups use the same mailboxes (cordn.ts). */
export function makeSignerHop({ connect = connectRelays, ttl = TTL, kind = KIND, check = checkSignerEvent, max = MAX_LEN, keep = 24, what = 'signer' }: { connect?: Connect; ttl?: number; kind?: number; check?: (ev: NostrEvent | null, pk: string) => string; max?: number; keep?: number; what?: string } = {}) {
  const box = new Map<string, Session>(); // private token (made by the browser) -> session
  const end = (tok: string) => {
    const s = box.get(tok); if (!s) return;
    box.delete(tok); clearTimeout(s.timer); s.wake?.(); s.conn.close();
  };
  // Before sign-in a session ends five minutes after it opened, whatever it
  // does. The owner's lasts while it is used.
  const arm = (tok: string, s: Session) => { clearTimeout(s.timer); s.timer = setTimeout(() => end(tok), ttl); s.timer.unref?.(); };
  const get = (tok: string, owner?: boolean) => {
    const s = box.get(tok);
    if (!s) throw new FetchError(what + ' session ended', 404);
    if (owner) { s.owner = true; arm(tok, s); }
    return s;
  };
  return {
    async open({ tok, pk, relays: list }: { tok: string; pk: string; relays: unknown } = {} as any, { owner = false, ip = '' } = {}) {
      const relays = cleanRelays(list);
      if (!relays) throw new FetchError(what + ' relays must be one to four public wss:// addresses', 400);
      if (!HEX64.test(tok || '') || !HEX64.test(pk || '')) throw new FetchError('bad connection key', 400);
      let s = box.get(tok);
      if (s && s.pk !== pk) throw new FetchError('bad connection key', 400);
      if (!s) {
        ip = visitor(ip);
        // Oldest first: a reload replaces that visitor's own earlier session.
        const mine = [...box].filter(([, x]) => (owner ? x.owner : !x.owner && x.ip === ip));
        if (mine.length >= (owner ? OWNER : PER_IP)) end(mine[0][0]);
        if (!owner && [...box.values()].filter((x) => !x.owner).length >= OPEN) throw new FetchError('too many sign-ins at once, try again in a minute', 429);
        s = { pk, ip, owner, evs: [], ids: new Set(), n: 0, sent: 0, wake: null } as unknown as Session; // conn is set below
        box.set(tok, s); arm(tok, s);
        s.conn = connect(relays, pk, (ev) => {
          if (ev?.kind !== kind || s!.ids.has(ev.id) || s!.evs.length >= keep || s!.ids.size >= 2000) return;
          if (typeof ev.content !== 'string' || ev.content.length > max || !ev.tags?.some((t) => t[0] === 'p' && t[1] === pk) || !valid(ev)) return;
          s!.ids.add(ev.id); s!.evs.push({ n: ++s!.n, ev: clean(ev) }); s!.wake?.();
        });
      }
      await within(s.conn.ready, 9000, `no ${what} relay answered`).catch((e) => { end(tok); throw e; });
      return { ok: true };
    },
    async send(tok: string, ev: NostrEvent, owner?: boolean) {
      const s = get(tok, owner), why = check(ev, s.pk);
      if (why) throw new FetchError(why, 400);
      if (!s.owner && ++s.sent > 20) throw new FetchError('slow down', 429);
      await within(s.conn.send(clean(ev)), 10000, `no ${what} relay took the message`);
      return { ok: true };
    },
    /** Waits for messages after number `after`; those before it are dropped. */
    async poll(tok: string, after: number, owner?: boolean, ms = 20000) {
      const s = get(tok, owner);
      s.evs = s.evs.filter((x) => x.n > after);
      s.wake?.(); // one waiter per session
      if (!s.evs.length) await new Promise<void>((r) => { const t = setTimeout(r, ms); s.wake = () => { clearTimeout(t); s.wake = null; r(); }; });
      return { events: s.evs.map((x) => x.ev), next: s.n };
    },
    close() { for (const t of [...box.keys()]) end(t); },
    get size() { return box.size; },
  };
}
