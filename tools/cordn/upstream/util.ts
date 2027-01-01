// Stands in for cordn-web's $lib/utils: the three helpers its services use.
const HEX = /^[0-9a-f]{64}$/;
export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const safeNormalizePubKey = (k: string) => { const n = k.trim().toLowerCase(); return HEX.test(n) ? n : ''; };
export function normalizePubKey(k: string) { const n = safeNormalizePubKey(k); if (!n) throw new Error('bad public key'); return n; }
