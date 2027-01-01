// config.ts — environment parsing. All settings come from /etc/hibiki/hibiki.env
// (written by install.sh) or the process environment in development.
import { nip19 } from 'nostr-tools';

const HEX64 = /^[0-9a-f]{64}$/;

export function decodePubkey(value: string | undefined) {
  const v = String(value || '').trim();
  if (HEX64.test(v)) return v;
  if (v.startsWith('npub1')) {
    const d = nip19.decode(v);
    if (d.type === 'npub' && HEX64.test(d.data)) return d.data;
  }
  return null;
}

function list(v: string | undefined, dflt: string) {
  const out = String(v ?? dflt).split(/[\s,]+/).filter(Boolean);
  for (const u of out) if (!/^wss?:\/\/[^\s/]+/.test(u)) throw new Error(`bad relay url ${u}`);
  return out;
}

export function loadConfig(env = process.env) {
  const owner = decodePubkey(env.HIBIKI_OWNER);
  if (!owner) throw new Error('HIBIKI_OWNER must be an npub or 64-char hex pubkey');
  const secret = String(env.HIBIKI_SECRET || '');
  if (!/^[0-9a-f]{64,}$/.test(secret)) throw new Error('HIBIKI_SECRET must be >=32 random bytes in hex');
  const port = Number(env.HIBIKI_PORT || 8795);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('bad HIBIKI_PORT');
  const dev = env.HIBIKI_DEV === '1';
  return Object.freeze({
    owner,
    secret: Buffer.from(secret, 'hex'),
    host: '127.0.0.1', // loopback only, Caddy fronts it
    port,
    dataDir: env.HIBIKI_DATA || '/var/lib/hibiki',
    // Optional relay of the node's own, read first and always published to.
    // Empty (the default, ADR-0007): the owner's relays, then the index relays.
    primaryRelay: list(env.HIBIKI_PRIMARY_RELAY, '')[0] || '',
    // The first takes only profiles and lists; so do the profile relays.
    indexRelays: list(env.HIBIKI_INDEX_RELAYS, 'wss://purplepag.es wss://relay.nos.social wss://relay.ditto.pub wss://relay.nostr.net wss://nos.lol'),
    profileRelays: list(env.HIBIKI_PROFILE_RELAYS, 'wss://profiles.nostr1.com'),
    // Relays named in sign-in links (ADR-0008): independent, none owned by a signer.
    signerRelays: list(env.HIBIKI_SIGNER_RELAYS || undefined, 'wss://relay.ditto.pub wss://offchain.pub wss://relay.nostr.net').slice(0, 4),
    // Private groups (ADR-0022): the coordinator that keeps their sealed messages,
    // and where it listens. No key, no private groups.
    cordn: { key: decodePubkey(env.HIBIKI_CORDN) || '', relays: list(env.HIBIKI_CORDN_RELAYS || undefined, 'wss://relay.contextvm.org wss://relay2.contextvm.org').slice(0, 4) },
    origin: (env.HIBIKI_ORIGIN || '').replace(/\/+$/, ''), // e.g. https://hibiki.example.com
    basePath: '/hibiki',
    imgBackend: ['auto', 'sharp', 'vips', 'copy'].includes(env.HIBIKI_IMG_BACKEND!) ? env.HIBIKI_IMG_BACKEND : 'auto',
    imgCacheBytes: Number(env.HIBIKI_IMG_CACHE_MB || 512) * 1024 * 1024,
    retainDays: Number(env.HIBIKI_RETAIN_DAYS || 14),
    engageDays: Number(env.HIBIKI_ENGAGE_DAYS || 7), // others' reactions, reposts, zap receipts (ADR-0004)
    syncMinutes: Number(env.HIBIKI_SYNC_MINUTES || 5),
    maxOutboxRelays: Number(env.HIBIKI_MAX_RELAYS || 24),
    dev, // dev: skips NIP-98 login on loopback; never set on a VPS
  });
}
