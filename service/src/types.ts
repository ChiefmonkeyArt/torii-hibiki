// types.ts — the shapes the service passes around (ADR-0015). Types only: none
// of this is in the built service. What a module returns is taken from the
// module itself, so there is one description of it. GPL-3.0-or-later.
import type { NostrEvent } from 'nostr-tools/pure';
import type { Filter } from 'nostr-tools/filter';
import type { loadConfig } from './config.ts';
import type { makeSigner } from './signer.ts';
import type { makeIngest } from './ingest.ts';
import type { makeLinks } from './links.ts';
import type { makePics, Look } from './story.ts';
import type { makeFeed } from './feed.ts';
import type { makeCache } from './imgcache.ts';
import type { EventStore } from 'applesauce-core';
import type { HibikiEventDatabase } from './eventdb.ts';

export type { NostrEvent, Filter };
export type Config = ReturnType<typeof loadConfig>;
export type Signer = ReturnType<typeof makeSigner>;
export type Ingest = ReturnType<typeof makeIngest>;
export type Links = ReturnType<typeof makeLinks>;
export type Pics = ReturnType<typeof makePics>;
export type Feed = ReturnType<typeof makeFeed>;
export type Cache = ReturnType<typeof makeCache>;
export type Store = EventStore & { database: HibikiEventDatabase };
export type Log = (...a: any[]) => void;

/** What reading a post needs; the database can hand out rows without the rest. */
export type Post = Pick<NostrEvent, 'kind' | 'pubkey' | 'tags' | 'content'>;
export type Tagged = Pick<NostrEvent, 'tags'>;

/** A picture, video or sound named in a post. */
export interface Media { type: 'image' | 'video' | 'audio'; url: string; alt: string; dim: string | null; thumb: string | null }

/** A page's own description of itself, as kept in the cache (raw addresses). */
export interface Preview {
  url: string; site: string; title: string; description: string; image: string | null; icon?: string | null; ogType?: string; canonical?: string | null;
  ld?: string[]; published?: string | null; price?: boolean; cart?: boolean; readMinutes?: number | null; tldr?: string[];
}
/** What is kept in memory about a shared link (ADR-0005). */
export interface LinkRecord {
  kind: string; key: string; url: string; site: string; title?: string; tldr?: string[] | null; readMinutes?: number | null;
  image?: string | null; icon?: string | null; description?: string; failed?: boolean; at?: number;
}

/** Reactions to a post: from the circle (ce), from everyone (ge), sats (z), reposts (rp). */
export interface Engagement { ce: number; ge: number; z: number; rp: number; replies: number; via: { pk: string; how: string }[]; me: { l?: number; r?: number } | null }
/** The public features the browser weighs (web/rank.js). */
export interface Features { c: number; h: number; ce: number; ge: number; z: number; a: number; s: number; m: number; l?: number; d?: number }
/** A post with what ranking needs; its card is built later (ADR-0013). */
export interface LightPost { ev: NostrEvent; e: Engagement; media: Media[]; links: string[]; id: string; pubkey: string; created_at: number; f: Features; repostedBy?: string[] }
/** Someone's words under a story. */
export interface Note { id: string; pubkey: string; content: string; created_at: number; bare?: number }
/** Anything on a page that names people or quotes posts. */
export interface Shown {
  pubkey: string; content?: string; via?: { pk: string }[]; repostedBy?: string[]; peek?: { pubkey: string }[]; sharers?: string[]; notes?: { pubkey: string }[]; quotes?: string[];
}

/** Payment details of someone who can be zapped. */
export interface PayInfo { callback: string; min: number; max: number; comment: number; nostrPubkey: string; lnurl: string; address?: string }
/** Turns picture bytes into something safe to serve (imaging.ts). */
export interface Imager { name: string; render(body: Buffer, w: number): Promise<{ body: Buffer; type: string }>; look?: (body: Buffer) => Promise<Look>; stop?: () => void; running?: () => boolean }
