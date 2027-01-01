// A stand-in for the Cordn coordinator: only what Hibiki asks of one.
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { v2 } from 'nostr-tools/nip44';
import { local } from './relay.mjs';

export async function standIn(url, sk) {
  const me = getPublicKey(sk), cards = new Map(), mail = [], log = [], doors = []; let n = 0;
  const now = () => Math.floor(Date.now() / 1000);
  const tools = {
    kp_publish: (a, who, ev) => { cards.set(who, { pk: who, kp_ref: a.kp_ref, last_resort: true, at: now(), event: ev }); return { kp_ref: a.kp_ref }; },
    kp_list: (a) => ({ keyPackages: a.search.flatMap((p) => { const c = cards.get(p); return c ? [{ pk: p, kp_ref: c.kp_ref, last_resort: true, at: c.at }] : []; }) }),
    kp_take: (a) => ({ keyPackage: cards.get(a.id) || null }),
    welcome_store: (a) => { mail.push({ ...a, at: ++n }); return {}; },
    welcome_take: (a, who) => {
      for (const c of a.consumed || []) { const i = mail.findIndex((m) => m.target_pk === who && m.kp_ref === c.kp_ref && m.at === c.at); if (i >= 0) mail.splice(i, 1); }
      return { welcomes: mail.filter((m) => m.target_pk === who).map(({ kp_ref, welcome_64, at, after }) => ({ kp_ref, welcome_64, at, after })) };
    },
    join_request_store: (a, who) => { doors.push({ gid: a.gid, pk: who, kp_ref: a.kp_ref, at: ++n }); return { at: n }; },
    join_request_take_many: (a) => {
      for (const c of a.consumed || []) { const i = doors.findIndex((d) => d.gid === c.gid && d.pk === c.pk && d.at === c.at); if (i >= 0) doors.splice(i, 1); }
      return { requests: doors.filter((d) => a.groups.some((g) => g.gid === d.gid)) };
    },
    msg_post: (a) => { const m = { cursor: ++n, gid: a.gid, msg_64: a.msg_64, at: now() }; log.push(m); return { cursor: m.cursor, gid: a.gid, at: m.at }; },
    msg_fetch_many: (a) => {
      const all = log.filter((m) => a.groups.some((g) => g.gid === m.gid && m.cursor > (g.after || 0))), messages = all.slice(0, a.limit);
      return { messages, ...(all.length > messages.length ? { next: { groups: a.groups, limit: a.limit } } : {}) };
    },
  };
  let line;
  line = local(url, 21059, me, async (w) => {
    const ev = JSON.parse(v2.decrypt(w.content, v2.utils.getConversationKey(sk, w.pubkey))), q = JSON.parse(ev.content);
    let result; try { result = { structuredContent: tools[q.params.name](q.params.arguments, ev.pubkey, ev), content: [] }; } catch (e) { result = { isError: true, content: [{ type: 'text', text: e.message }] }; }
    const one = generateSecretKey(), inner = finalizeEvent({ kind: 25910, created_at: now(), tags: [['p', ev.pubkey], ['e', ev.id]], content: JSON.stringify({ jsonrpc: '2.0', id: q.id, result }) }, sk);
    const text = JSON.stringify(inner); if (text.length > 65000) return long(ev, q, { jsonrpc: '2.0', id: q.id, result });
    line.send(finalizeEvent({ kind: 21059, created_at: now(), tags: [['p', ev.pubkey]], content: v2.encrypt(text, v2.utils.getConversationKey(one, ev.pubkey)) }, one));
  });
  async function long(ev, q, msg) {
    const { createHash } = await import('node:crypto'), text = JSON.stringify(msg), bits = text.match(/[\s\S]{1,40000}/g);
    const frames = [{ frameType: 'start', digest: 'sha256:' + createHash('sha256').update(text).digest('hex'), totalBytes: Buffer.byteLength(text), totalChunks: bits.length }, ...bits.map((data) => ({ frameType: 'chunk', data })), { frameType: 'end' }];
    for (const [i, f] of frames.entries()) {
      const one = generateSecretKey(), inner = finalizeEvent({ kind: 25910, created_at: now(), tags: [['p', ev.pubkey], ['e', ev.id]], content: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: q.id, progress: i + 1, cvm: { type: 'oversized-transfer', ...f } } }) }, sk);
      line.send(finalizeEvent({ kind: 21059, created_at: now(), tags: [['p', ev.pubkey]], content: v2.encrypt(JSON.stringify(inner), v2.utils.getConversationKey(one, ev.pubkey)) }, one));
    }
  }
  await line.ready;
  return { tables: () => [[...cards.values()], mail, log], kill: () => line.close() };
}
