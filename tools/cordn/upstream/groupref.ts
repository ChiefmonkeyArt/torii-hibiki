import { concatBytes, hexToBytes } from '@noble/hashes/utils.js';
import { bech32 } from '@scure/base';

/** Where a group is, for someone who wants to ask to join: spec/applications/group-ref.md. It opens nothing. */
export function encodeGroupRef(ref: { gid: string; coordinatorPubkey: string; relays: string[] }): string {
  const text = new TextEncoder(), part = (type: number, value: Uint8Array) => concatBytes(new Uint8Array([type, value.length]), value);
  const gid = text.encode(ref.gid);
  if (!gid.length || gid.length > 255) throw new Error('Invalid group reference: gid');
  return bech32.encode('cordn', bech32.toWords(concatBytes(...ref.relays.map((r) => part(2, text.encode(r))), part(1, hexToBytes(ref.coordinatorPubkey)), part(0, gid))), false);
}
