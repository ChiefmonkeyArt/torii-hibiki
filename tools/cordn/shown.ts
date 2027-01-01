// What a person sees in a private chat, for both kinds of private group. GPL-3.0-or-later.
/** One line in a chat. kind -1 is a note about the group itself. */
export interface Row { c: number; at: number; pk: string; id: string; kind: number; tags: string[][]; content: string; who?: string }
const REPLY = (r: Row) => (r.kind === 1111 ? r.tags.find((t) => t[0] === 'e')?.[1] : r.tags.find((t) => t[0] === 'q')?.[1] || r.tags.find((t) => t[0] === 'e' && t[3] !== 'mention')?.[1]) || '';
/** What a person sees: edits, deletions and likes folded into the messages they belong to. */
export function shown(list: Row[], me: string) {
  const out = new Map<string, any>();
  for (const r of list) {
    const t = out.get(r.tags.find((y) => y[0] === 'e')?.[1] || '');
    if (r.kind === -1) out.set(r.id, { id: r.id, pubkey: r.pk, created_at: r.at, note: r.content, who: r.who });
    else if (r.kind === 9 || r.kind === 1111) out.set(r.id, { id: r.id, pubkey: r.pk, created_at: r.at, kind: r.kind, content: r.content, re: REPLY(r), rx: [], media: [], links: [] });
    else if (r.kind === 1010) { if (t && t.pubkey === r.pk && r.content.trim()) t.content = r.content; }
    else if (r.kind === 5) { if (t && t.pubkey === r.pk) out.delete(t.id); }
    else if (r.kind === 7) {
      const k = !r.content.trim() || r.content === '+' ? '\u2665' : Array.from(r.content.trim()).slice(0, 24).join('');
      if (!t?.rx) continue;
      const o = t.rx.find((v: any) => v[0] === k) || (t.rx.push([k, 0, false, []]), t.rx[t.rx.length - 1]);
      if (!o[3].includes(r.pk)) { o[3].push(r.pk); o[1]++; if (r.pk === me) o[2] = true; }
    } else out.set(r.id, { id: r.id, pubkey: r.pk, created_at: r.at, kind: r.kind, content: '', rx: [], media: [], links: [], odd: true });
  }
  return [...out.values()];
}
