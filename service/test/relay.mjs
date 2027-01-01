// A small relay for tests: keeps nothing but what it is given, hands on live
// events to matching subscriptions. Any message size.
import http from 'node:http';
import { createHash } from 'node:crypto';
import { RelayPool } from 'applesauce-relay';

export async function relay() {
  const socks = new Set(), subs = new Map(), evs = [], srv = http.createServer();
  const match = (e, f) => (!f.ids || f.ids.includes(e.id)) && (!f.kinds || f.kinds.includes(e.kind)) && (!f.authors || f.authors.includes(e.pubkey)) && (!f.since || e.created_at >= f.since) && Object.entries(f).every(([k, v]) => k[0] !== '#' || e.tags.some((t) => t[0] === k[1] && v.includes(t[1])));
  srv.on('upgrade', (req, s) => {
    socks.add(s); let buf = Buffer.alloc(0), part = [];
    const mine = new Map(); subs.set(s, { mine, say });
    s.on('error', () => {}); s.on('close', () => { socks.delete(s); subs.delete(s); });
    s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
    function frame(op, b) { const n = b.length, h = n < 126 ? Buffer.from([op, n]) : n < 65536 ? Buffer.from([op, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([op, 127, 0, 0, 0, 0]), Buffer.from([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255])]); s.write(Buffer.concat([h, b])); }
    function say(m) { frame(0x81, Buffer.from(JSON.stringify(m))); }
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 2) return;
        let n = buf[1] & 127, o = 2;
        if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4; } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); o = 10; }
        if (buf.length < o + 4 + n) return;
        const key = buf.subarray(o, o + 4), b = Buffer.from(buf.subarray(o + 4, o + 4 + n)), op = buf[0] & 15, fin = buf[0] & 128; buf = buf.subarray(o + 4 + n);
        for (let i = 0; i < b.length; i++) b[i] ^= key[i & 3];
        if (op === 8) { s.end(); return; }
        if (op === 9) { frame(0x8a, b); continue; }
        if (op > 2) continue;
        part.push(b); if (!fin) continue;
        const [t, a, ...f] = JSON.parse(Buffer.concat(part).toString()); part = [];
        if (t === 'REQ') { mine.set(a, f); for (const e of evs) if (f.some((x) => match(e, x))) say(['EVENT', a, e]); say(['EOSE', a]); }
        else if (t === 'CLOSE') mine.delete(a);
        else if (t === 'EVENT') { evs.push(a); say(['OK', a.id, true, '']); for (const { mine: m, say: to } of subs.values()) for (const [id, q] of m) if (q.some((x) => match(a, x))) to(['EVENT', id, a]); }
      }
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `ws://127.0.0.1:${srv.address().port}`, evs, close() { for (const s of socks) s.destroy(); srv.close(); } };
}

/** What connectKind in signerhop.ts does, without its refusal of local addresses. */
export function local(url, kind, pk, on) {
  const pool = new RelayPool(); let sub;
  const ready = new Promise((ok) => { sub = pool.relay(url).subscription([{ kinds: [kind], '#p': [pk], since: Math.floor(Date.now() / 1000) - 30 }]).subscribe({ next: (m) => (m === 'EOSE' ? ok() : m?.kind && on(m)), error() {} }); });
  return { ready, send: async (ev) => { await ready; const [a] = await pool.publish([url], ev); if (!a?.ok) throw new Error('refused'); }, close() { sub.unsubscribe(); pool.close(); } };
}
