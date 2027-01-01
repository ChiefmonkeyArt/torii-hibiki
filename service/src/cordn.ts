// cordn.ts — private groups (ADR-0022): carries sealed envelopes between the
// owner's browser and the Cordn coordinator this node is set to use. Same
// mailboxes as a remote signer, for the owner only and to one address only.
// The node cannot open them: it checks the envelope and passes it on.
import { connectKind, makeSignerHop } from './signerhop.ts';
import { valid } from './nwc.ts';
import { FetchError } from './safefetch.ts';
import type { Config, NostrEvent } from './types.ts';

const KIND = 21059, MAX = 120000; // NIP-44's largest message, in base64

export function checkSealed(ev: NostrEvent | null, coord: string, now = Math.floor(Date.now() / 1000)) {
  if (!ev || typeof ev !== 'object' || Array.isArray(ev) || ev.kind !== KIND) return 'not a sealed envelope';
  if (!Array.isArray(ev.tags) || ev.tags.length !== 1 || ev.tags[0]?.[0] !== 'p' || ev.tags[0][1] !== coord) return 'wrong address';
  if (typeof ev.content !== 'string' || !ev.content || ev.content.length > MAX) return 'bad content';
  if (!Number.isInteger(ev.created_at) || Math.abs(now - ev.created_at) > 600) return 'check the clock on this device';
  return valid(ev) ? '' : 'bad signature';
}

export function makeCordn({ cfg, connect }: { cfg: Config; connect?: NonNullable<Parameters<typeof makeSignerHop>[0]>['connect'] }) {
  const { key, relays } = cfg.cordn;
  const hop = makeSignerHop({ connect: connect || ((r, pk, on) => connectKind(KIND, r, pk, on)), kind: KIND, check: (ev) => checkSealed(ev, key), max: MAX, keep: 80, what: 'private groups' });
  return {
    async act(route: string, b: { tok: string; pk: string; ev: NostrEvent; after: number }) {
      if (!key) throw new FetchError('private groups are not set up on this node', 404);
      if (route === 'open') return hop.open({ tok: b?.tok, pk: b?.pk, relays }, { owner: true });
      if (route === 'send') return hop.send(b?.tok, b?.ev, true);
      if (route === 'poll') return hop.poll(b?.tok, Number(b?.after) || 0, true);
      throw new FetchError('not found', 404);
    },
    close: hop.close,
  };
}
