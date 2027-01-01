// Talks to one Cordn coordinator through Hibiki's own node (ADR-0022). Every
// request is a signed Nostr event sealed with NIP-44 inside a one-use gift wrap,
// so the relays and the node carry bytes they cannot read. GPL-3.0-or-later.
import { finalizeEvent, generateSecretKey, getPublicKey, verifyEvent, type NostrEvent } from 'nostr-tools/pure';
import { v2 } from 'nostr-tools/nip44';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

export type Call = (route: string, body: unknown) => Promise<any>;
export interface Signer { signEvent(t: { kind: number; created_at: number; tags: string[][]; content: string }): Promise<NostrEvent>; nip44: { encrypt(pk: string, s: string): Promise<string>; decrypt(pk: string, s: string): Promise<string> } }
interface Wait { ok(v: any): void; no(e: Error): void; parts: Map<number, any>; sealed: number }
interface Box { tok: string; pk: string; after: number; ready: Promise<unknown>; on: boolean; waits: Map<string, Wait>; open(ev: NostrEvent): Promise<string> }

const KIND = 25910, WRAP = 21059, MAX = 60000;
const now = () => Math.floor(Date.now() / 1000);
export const rand = (n = 16) => bytesToHex(crypto.getRandomValues(new Uint8Array(n)));
const plain = (e: NostrEvent): NostrEvent => ({ id: e.id, pubkey: e.pubkey, created_at: e.created_at, kind: e.kind, tags: e.tags, content: e.content, sig: e.sig });
export const genuine = (e: NostrEvent) => { try { return verifyEvent(plain(e)); } catch { return false; } };
export class Refused extends Error {}

export function makeLink(x: { coord: string; owner: string; signer(): Promise<Signer>; call: Call }) {
  const sk = generateSecretKey(); // everyday requests are signed with this, never with the owner's key
  const boxes: Record<string, Box | undefined> = {};

  function box(stable: boolean): Box {
    const pk = stable ? x.owner : getPublicKey(sk), have = boxes[pk];
    if (have) return have;
    const b: Box = { tok: rand(32), pk, after: 0, on: false, waits: new Map(), ready: Promise.resolve(),
      open: async (ev) => (stable ? (await x.signer()).nip44.decrypt(ev.pubkey, ev.content) : v2.decrypt(ev.content, v2.utils.getConversationKey(sk, ev.pubkey))) };
    b.ready = x.call('cordn/open', { tok: b.tok, pk });
    b.ready.catch(() => { if (boxes[pk] === b) delete boxes[pk]; });
    return (boxes[pk] = b);
  }
  function drop(b: Box, e: Error) { if (boxes[b.pk] === b) delete boxes[b.pk]; for (const w of b.waits.values()) w.no(e); b.waits.clear(); }
  async function listen(b: Box) {
    if (b.on) return;
    b.on = true;
    for (let bad = 0; b.waits.size;) {
      let r: { events: NostrEvent[]; next: number };
      try { r = await x.call('cordn/poll', { tok: b.tok, after: b.after }); bad = 0; } catch (e) {
        if ((e as any).status || ++bad > 3) { drop(b, e as Error); break; }
        await new Promise((ok) => setTimeout(ok, 800)); continue;
      }
      b.after = r.next;
      for (const ev of r.events) await take(b, ev).catch(() => {}); // noise from strangers
    }
    b.on = false;
  }
  async function take(b: Box, ev: NostrEvent) {
    if (ev.kind !== WRAP || !b.waits.size) return;
    // A stranger can address the owner's key too; the signer is not asked for ever.
    for (const [id, w] of b.waits) if (++w.sealed > 40) { b.waits.delete(id); w.no(new Error('too many sealed answers')); }
    const m = JSON.parse(await b.open(ev)) as NostrEvent;
    if (m.kind !== KIND || m.pubkey !== x.coord || !m.tags.some((t) => t[0] === 'p' && t[1] === b.pk) || !genuine(m)) return;
    const id = m.tags.find((t) => t[0] === 'e')?.[1] || '', w = b.waits.get(id);
    if (!w) return;
    const end = (j: any) => {
      b.waits.delete(id);
      if (j.error) return w.no(new Refused(String(j.error.message || 'refused')));
      if (j.result?.isError) return w.no(new Refused(String(j.result.content?.[0]?.text || 'refused')));
      w.ok(j.result?.structuredContent);
    };
    const j = JSON.parse(m.content), f = j.params?.cvm;
    if ('result' in j || 'error' in j) return end(j);
    // A long answer comes in numbered pieces (ContextVM CEP-22).
    if (j.method !== 'notifications/progress' || f?.type !== 'oversized-transfer') return;
    if (f.frameType === 'abort') { b.waits.delete(id); return w.no(new Error('the coordinator stopped its answer')); }
    w.parts.set(Number(j.params.progress), f);
    const all = [...w.parts].sort((a, c) => a[0] - c[0]).map((p) => p[1]), head = all.find((p) => p.frameType === 'start'), bits = all.filter((p) => p.frameType === 'chunk');
    if (!head || bits.length !== head.totalChunks) return;
    const text = bits.map((p) => String(p.data)).join(''), raw = new TextEncoder().encode(text);
    if (raw.length !== head.totalBytes || 'sha256:' + bytesToHex(sha256(raw)) !== head.digest) { b.waits.delete(id); return w.no(new Error('a long answer arrived damaged')); }
    end(JSON.parse(text));
  }

  /** One request. `stable`: signed by the owner's signer, because the coordinator must know who asks. */
  return async function ask(name: string, args: unknown, stable = false): Promise<any> {
    const id = rand(), content = JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args, _meta: { progressToken: id } } });
    const t = { kind: KIND, created_at: now(), tags: [['p', x.coord], ['support_encryption'], ['support_encryption_ephemeral'], ['support_oversized_transfer']], content };
    const ev = stable ? plain(await (await x.signer()).signEvent(t)) : plain(finalizeEvent(t, sk));
    if (stable && (ev.pubkey !== x.owner || ev.content !== content || !genuine(ev))) throw new Error('that signer holds a different key');
    const text = JSON.stringify(ev);
    if (new TextEncoder().encode(text).length > MAX) throw new Error('that is too big to send');
    const one = generateSecretKey(), wrap = plain(finalizeEvent({ kind: WRAP, created_at: now(), tags: [['p', x.coord]], content: v2.encrypt(text, v2.utils.getConversationKey(one, x.coord)) }, one));
    for (let again = 0; ; again++) {
      const b = box(stable);
      try {
        await b.ready;
        return await new Promise((ok, no) => {
          const timer = setTimeout(() => { b.waits.delete(ev.id); no(new Error('private groups are not answering right now')); }, 30000);
          const w: Wait = { parts: new Map(), sealed: 0, ok: (v) => { clearTimeout(timer); ok(v); }, no: (e) => { clearTimeout(timer); no(e); } };
          b.waits.set(ev.id, w); listen(b);
          x.call('cordn/send', { tok: b.tok, ev: wrap }).catch((e) => { if (e.status === 404) drop(b, e); else { b.waits.delete(ev.id); w.no(e); } });
        });
      } catch (e) { if ((e as any).status !== 404 || again) throw e; } // the node forgot an idle mailbox: open a new one
    }
  };
}
