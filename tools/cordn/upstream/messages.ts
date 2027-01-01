// Message envelope, sender and Commit checks from cordn-web's
// src/lib/services/chatGroupMessages.svelte.ts (MIT, see LICENSE).
import {
	base64ToBytes, bytesToBase64, contentTypes, createApplicationMessage, defaultProposalTypes, encode,
	getCredentialFromLeafIndex, isDefaultProposal, mlsMessageDecoder, mlsMessageEncoder, processMessage,
	senderTypes, unsafeTestingAuthenticationService,
	type ClientState, type IncomingMessageCallback, type LeafIndex, type RatchetTree
} from 'ts-mls';
import { getEventHash, type UnsignedEvent } from 'nostr-tools/pure';
import { assertCommitCredentialContinuity, assertMlsIncomingPolicy, EXTERNAL_COMMIT_DETAIL, MlsPolicyRejectionError } from './policy.ts';
import { getCordnCipherSuite } from './mls.ts';

export interface ChatCordnMessageEnvelope extends UnsignedEvent {
	id: string;
}
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function finalizeCordnMessageEvent(event: UnsignedEvent): ChatCordnMessageEnvelope {
	return {
		...event,
		id: getEventHash(event)
	};
}

function encodeCordnMessageEvent(event: ChatCordnMessageEnvelope): Uint8Array {
	return encoder.encode(JSON.stringify(event));
}

export function decodeCordnMessageEvent(bytes: Uint8Array): ChatCordnMessageEnvelope {
	const parsed = JSON.parse(decoder.decode(bytes)) as unknown;
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
		throw new Error('Invalid cordn message envelope');
	}

	const candidate = parsed as Record<string, unknown>;
	if ('sig' in candidate) {
		throw new Error('Cordn message envelope must not include sig');
	}

	if (typeof candidate['id'] !== 'string') {
		throw new Error('Invalid cordn message envelope');
	}

	const unsigned = candidate as UnsignedEvent;
	const id = getEventHash(unsigned);
	if (candidate['id'] !== id) {
		throw new Error('Cordn message envelope id mismatch');
	}

	return { ...unsigned, id };
}

export function encodeAuthenticatedSender(stablePubkey: string): Uint8Array {
	return encoder.encode(stablePubkey);
}

const HEX_64 = /^[0-9a-f]{64}$/;

export function normalizeHex64(value: string): string | null {
	const normalized = value.trim().toLowerCase();
	return HEX_64.test(normalized) ? normalized : null;
}

export function ratchetTreeForEpoch(state: ClientState, epoch: bigint): RatchetTree | undefined {
	return epoch === state.groupContext.epoch
		? state.ratchetTree
		: state.historicalReceiverData.get(epoch)?.ratchetTree;
}

/** Leaf identity from the MLS senderData leaf credential — AAD and envelope
 *  pubkey are sender-controlled claims that must match that leaf. */
export function resolveLeafIdentity(
	tree: RatchetTree | undefined,
	senderLeafIndex: number | undefined
): string | null {
	if (
		!tree ||
		senderLeafIndex === undefined ||
		!Number.isInteger(senderLeafIndex) ||
		senderLeafIndex < 0
	) {
		return null;
	}
	try {
		const credential = getCredentialFromLeafIndex(tree, senderLeafIndex as LeafIndex);
		if (!('identity' in credential) || !(credential.identity instanceof Uint8Array)) {
			return null;
		}
		return normalizeHex64(decoder.decode(credential.identity));
	} catch {
		return null;
	}
}

export function aadMatchesLeaf(aad: Uint8Array, leafPubkey: string | null): string | null {
	if (!leafPubkey || aad.length === 0) return null;
	return normalizeHex64(decoder.decode(aad)) === leafPubkey ? leafPubkey : null;
}

export async function createApplicationMessageBase64(params: {
	state: ClientState;
	event: Omit<ChatCordnMessageEnvelope, 'id'>;
	authenticatedData?: Uint8Array;
}): Promise<{
	newState: ClientState;
	opaqueMessageBase64: string;
	event: ChatCordnMessageEnvelope;
}> {
	const cipherSuite = await getCordnCipherSuite();
	const event = finalizeCordnMessageEvent(params.event);
	const result = await createApplicationMessage({
		context: { cipherSuite, authService: unsafeTestingAuthenticationService },
		state: params.state,
		message: encodeCordnMessageEvent(event),
		authenticatedData: params.authenticatedData
	});

	return {
		newState: result.newState,
		opaqueMessageBase64: bytesToBase64(encode(mlsMessageEncoder, result.message)),
		event
	};
}

export async function processMessageBase64(params: {
	state: ClientState;
	opaqueMessageBase64: string;
	callback?: IncomingMessageCallback;
}): Promise<{ processed: Awaited<ReturnType<typeof processMessage>>; epoch: bigint }> {
	const cipherSuite = await getCordnCipherSuite();
	const decoded = mlsMessageDecoder(base64ToBytes(params.opaqueMessageBase64), 0);

	if (!decoded) {
		throw new Error('Invalid MLS message');
	}

	const message = decoded[0];
	const epoch =
		message.wireformat === 2 && 'privateMessage' in message
			? message.privateMessage.epoch
			: message.wireformat === 1 && 'publicMessage' in message
				? message.publicMessage.content.epoch
				: undefined;
	if (epoch === undefined) {
		throw new Error('Expected framed MLS message');
	}

	if (
		message.wireformat === 1 &&
		'publicMessage' in message &&
		message.publicMessage.content.contentType === contentTypes.commit &&
		message.publicMessage.content.sender.senderType !== senderTypes.member
	) {
		throw new MlsPolicyRejectionError(EXTERNAL_COMMIT_DETAIL);
	}

	let committerLeafIndex: number | undefined;
	let updateTargetIndices: number[] = [];
	const processed = await processMessage({
		context: { cipherSuite, authService: unsafeTestingAuthenticationService },
		state: params.state,
		message: message as Parameters<typeof processMessage>[0]['message'],
		callback: (incoming) => {
			assertMlsIncomingPolicy(incoming, params.state);
			if (incoming.kind === 'commit') {
				committerLeafIndex = incoming.senderLeafIndex;
				updateTargetIndices = (incoming.proposals ?? [])
					.filter(
						(entry) =>
							isDefaultProposal(entry.proposal) &&
							entry.proposal.proposalType === defaultProposalTypes.update
					)
					.map((entry) => entry.senderLeafIndex)
					.filter((index): index is number => index !== undefined);
			}
			return params.callback ? params.callback(incoming) : 'accept';
		}
	});
	if (
		committerLeafIndex !== undefined &&
		processed.kind === 'newState' &&
		processed.actionTaken !== 'reject' &&
		processed.newState.groupActiveState?.kind !== 'removedFromGroup'
	) {
		assertCommitCredentialContinuity(params.state.ratchetTree, processed.newState.ratchetTree, [
			committerLeafIndex,
			...updateTargetIndices
		]);
	}
	return { processed, epoch };
}

