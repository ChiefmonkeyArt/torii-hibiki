// marmot.ts — White Noise groups (Marmot, ADR-0026): carries sealed events
// between the owner's browser and the relays a group uses, because the page may
// only talk to its own node. The node holds no key and cannot open them.
import { RelayPool } from 'applesauce-relay';
import { lastValueFrom, tap, ignoreElements, defaultIfEmpty } from 'rxjs';
import { relayOk, valid } from './nwc.ts';
import { FetchError } from './safefetch.ts';
import type { Config, Filter, Ingest, NostrEvent } from './types.ts';

const READ = [445, 1059, 30443], MAX = 200000;
const HEX = /^[0-9a-f]{64}$/;
const bad = (m: string): never => { throw new FetchError(m, 400); };

/** Only what a White Noise group needs: its messages by group, and sealed mail and key packages of the owner. */
export function checkFilter(f: any, owner: string): Filter {
  const keys = Object.keys(f || {}), kinds = f?.kinds;
  const hex = (v: unknown, n: number) => Array.isArray(v) && v.length > 0 && v.length <= n && v.every((s) => HEX.test(s)), num = (v: unknown) => v === undefined || Number.isInteger(v);
  if (!Array.isArray(kinds) || kinds.length !== 1 || !READ.includes(kinds[0]) || keys.some((k) => !['kinds', 'authors', '#h', '#p', 'since', 'until', 'limit'].includes(k))) bad('not a White Noise request');
  if (kinds[0] === 445 ? !hex(f['#h'], 50) : kinds[0] === 1059 ? f['#p']?.length !== 1 || f['#p'][0] !== owner : f.authors?.length !== 1 || f.authors[0] !== owner) bad('not a White Noise request');
  if (!num(f.since) || !num(f.until) || !num(f.limit)) bad('bad times');
  return { ...f, limit: Math.min(500, f.limit ?? 500) };
}
/** A group message signed with a one-use key, or the owner's own key package or list of inbox relays. */
export function checkEvent(ev: any, owner: string) {
  if (!ev || typeof ev !== 'object' || typeof ev.content !== 'string' || ev.content.length > MAX || !Array.isArray(ev.tags)) return 'not an event';
  if (ev.kind === 445 ? !ev.tags.some((t: string[]) => t[0] === 'h' && HEX.test(t[1])) : ![30443, 10050].includes(ev.kind) || ev.pubkey !== owner) return 'not a White Noise event';
  return valid(ev) ? '' : 'bad signature';
}

export function makeMarmot({ cfg, ingest, ok = relayOk }: { cfg: Config; ingest: Pick<Ingest, 'query' | 'graph'>; ok?: (u: string) => boolean }) {
  const pool = new RelayPool();
  const at = (r: string) => { const x = pool.relay(r); x.keepAlive = 5 * 60000; return x; };
  const list = (v: unknown) => { const l = [...new Set((Array.isArray(v) ? v : []).map(String))]; if (!l.length || l.length > 12) bad('bad relays'); const good = l.filter(ok); if (!good.length) bad('those relays cannot be used'); return good; };
  /** With `quick`, once one relay has answered the others get a moment more: a chat should not wait for one that is down. */
  async function read(relays: string[], filter: Filter, quick = false) {
    const evs = new Map<string, NostrEvent>(), down: string[] = [];
    const left = new Set(relays); let first = () => {}; const some = new Promise<void>((done) => { first = done; }).then(() => new Promise((done) => setTimeout(done, 1200)));
    const all = Promise.all(relays.map(async (r) => {
      try { await lastValueFrom(at(r).request([filter], { timeout: 8000, reconnect: 0 } as any).pipe(tap((e) => { evs.set(e.id, e as NostrEvent); }), ignoreElements(), defaultIfEmpty(null))); first(); } catch { down.push(r); }
      left.delete(r);
    }));
    await (quick ? Promise.race([all, some]) : all);
    return { events: [...evs.values()], down: [...down, ...left] };
  }
  /** Where others leave the owner's sealed mail (10050) and look for key packages (10002). */
  async function home() {
    const evs = await ingest.query([...new Set([...cfg.indexRelays, ...ingest.graph.ownerRelays])].slice(0, 8), [{ kinds: [10050, 10002], authors: [cfg.owner] }], 5000);
    const from = (k: number, t: string) => { const e = evs.filter((x) => x.kind === k).sort((a, b) => b.created_at - a.created_at)[0]; return [...new Set((e?.tags || []).filter((x) => x[0] === t && x[1] && x[2] !== 'read').map((x) => x[1].replace(/\/+$/, '')))].filter(ok).slice(0, 6); };
    return { inbox: from(10050, 'relay'), outbox: from(10002, 'r') };
  }
  return {
    async act(route: string, b: any) {
      if (route === 'relays') return home();
      if (route === 'read') return read(list(b?.relays), checkFilter(b?.filter, cfg.owner), b?.quick === true);
      if (route === 'send') {
        const why = checkEvent(b?.ev, cfg.owner), ask = list(b?.relays); if (why) bad(why);
        return Promise.all(ask.map(async (r) => { try { const a = await at(r).publish(b.ev, { timeout: 8000, reconnect: 0, retries: 0 } as any); return { from: r, ok: a.ok, message: a.message }; } catch (e) { return { from: r, ok: false, message: e?.message, uncertain: true }; } }));
      }
      throw new FetchError('not found', 404);
    },
    close: () => pool.close?.(),
  };
}
