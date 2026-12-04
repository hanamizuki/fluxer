// SPDX-License-Identifier: AGPL-3.0-or-later

// fork: the half of the Sprite's setup that needs the user's sign-in. It creates the bot, adds it
// to a community and gives it a channel, handing each result to the Mac app before the next call,
// so a setup that stops part way resumes where it stopped instead of making a second bot or channel.

import {Endpoints} from '@app/features/app/constants/Endpoints';
import {HttpError} from '@app/features/platform/types/EndpointError';
import {APIErrorCodes} from '@fluxer/constants/src/ApiErrorCodes';
import {ChannelTypes, Permissions} from '@fluxer/constants/src/ChannelConstants';
import type {SoloCrewDesktopAPI, SoloCrewSprite, SoloCrewSpriteUpdate} from '@fluxer/desktop_ipc/src/SoloCrewContract';

export const SPRITE_CHANNEL_NAME = 'sprite';

/** What the plugin needs in its channel: read, write, react and attach. */
export const SPRITE_PERMISSIONS = (
	Permissions.VIEW_CHANNEL |
	Permissions.SEND_MESSAGES |
	Permissions.READ_MESSAGE_HISTORY |
	Permissions.ADD_REACTIONS |
	Permissions.ATTACH_FILES |
	Permissions.EMBED_LINKS
).toString();

export type SpriteCommunity =
	| {readonly kind: 'existing'; readonly guildId: string}
	| {readonly kind: 'new'; readonly name: string};

export interface SpriteSetupRequest {
	readonly claudeConfig: string;
	readonly name: string;
	readonly ownerId: string;
	readonly apiUrl: string;
	readonly community: SpriteCommunity;
	readonly skipPermissions: boolean;
}

export type SpritePost = <T>(path: string, body: Record<string, unknown>) => Promise<T>;
export type SpriteSetupStep = 'bot' | 'community' | 'channel';

/** A server call succeeded but the Mac app couldn't record it. Retrying sends `update` again first. */
export class SpriteSaveError extends Error {
	readonly update: SoloCrewSpriteUpdate;

	constructor(update: SoloCrewSpriteUpdate, cause: unknown) {
		// Electron prefixes the main process's error with the channel it came through.
		const reason = (cause instanceof Error ? cause.message : String(cause)).replace(
			/^Error invoking remote method '[^']+': (Error: )?/,
			'',
		);
		super(`Could not save the Sprite on this Mac: ${reason}.`, {cause});
		this.name = 'SpriteSaveError';
		this.update = update;
	}
}

/** The API address the plugin connects to, from the instance's public API endpoint. */
export function spriteApiUrl(apiPublicEndpoint: string): string {
	return `${apiPublicEndpoint.replace(/\/+$/, '')}/v10`;
}

function requireSprite(sprite: SoloCrewSprite | null): SoloCrewSprite {
	if (sprite === null) throw new Error('The Mac app has no Sprite to continue');
	return sprite;
}

function isBotAlreadyInGuild(error: unknown): boolean {
	return (
		error instanceof HttpError && (error.body as {code?: unknown} | null)?.code === APIErrorCodes.BOT_ALREADY_IN_GUILD
	);
}

export async function setUpSprite(
	post: SpritePost,
	desktop: Pick<SoloCrewDesktopAPI, 'saveSprite'>,
	request: SpriteSetupRequest,
	options: {readonly unsaved?: SoloCrewSpriteUpdate; readonly onStep?: (step: SpriteSetupStep) => void} = {},
): Promise<SoloCrewSprite> {
	const save = async (update: SoloCrewSpriteUpdate): Promise<SoloCrewSprite> => {
		try {
			return requireSprite((await desktop.saveSprite(update)).sprite);
		} catch (error) {
			throw new SpriteSaveError(update, error);
		}
	};
	if (options.unsaved !== undefined) await save(options.unsaved);
	let sprite = await save({
		claudeConfig: request.claudeConfig,
		name: request.name,
		ownerId: request.ownerId,
		apiUrl: request.apiUrl,
		skipPermissions: request.skipPermissions,
	});
	if (sprite.applicationId === null || !sprite.hasToken) {
		options.onStep?.('bot');
		const application = await post<{id: string; bot?: {id: string; token?: string}}>(Endpoints.OAUTH_APPLICATIONS, {
			name: request.name,
			redirect_uris: [],
		});
		if (application.bot?.token == null) throw new Error('The server did not return a bot token');
		sprite = await save({applicationId: application.id, botId: application.bot.id, token: application.bot.token});
	}
	const {community} = request;
	const chosenGuildId = community.kind === 'existing' ? community.guildId : null;
	// Until the channel exists the user may pick another existing community; a new one is made once.
	if (
		sprite.guildId === null ||
		(sprite.channelId === null && chosenGuildId !== null && chosenGuildId !== sprite.guildId)
	) {
		options.onStep?.('community');
		const guildId =
			community.kind === 'existing'
				? community.guildId
				: (await post<{id: string}>(Endpoints.GUILDS, {name: community.name})).id;
		sprite = await save({guildId});
	}
	if (sprite.channelId === null) {
		const {applicationId, guildId} = sprite;
		if (applicationId === null || guildId === null) throw new Error('The Sprite has no bot or community yet');
		options.onStep?.('channel');
		try {
			await post(Endpoints.OAUTH_CONSENT, {
				client_id: applicationId,
				scope: 'bot',
				guild_id: guildId,
				permissions: SPRITE_PERMISSIONS,
			});
		} catch (error) {
			// A retry after the bot joined but before its channel existed.
			if (!isBotAlreadyInGuild(error)) throw error;
		}
		const channel = await post<{id: string}>(Endpoints.GUILD_CHANNELS(guildId), {
			name: SPRITE_CHANNEL_NAME,
			type: ChannelTypes.GUILD_TEXT,
		});
		sprite = await save({channelId: channel.id});
	}
	return sprite;
}
