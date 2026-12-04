// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {HttpError} from '@app/features/platform/types/EndpointError';
import {
	type SpritePost,
	SpriteSaveError,
	type SpriteSetupRequest,
	setUpSprite,
	spriteApiUrl,
} from '@app/features/solocrew/SpriteSetup';
import type {SoloCrewSprite, SoloCrewSpriteUpdate, SoloCrewState} from '@fluxer/desktop_ipc/src/SoloCrewContract';

const request: SpriteSetupRequest = {
	claudeConfig: '/Users/someone/.claude',
	name: 'Sprite',
	ownerId: '100',
	apiUrl: 'https://chat.example.com/api/v10',
	community: {kind: 'new', name: 'SoloCrew'},
};

/** Records each update the way the Mac app merges it; the token only flips hasToken. */
function fakeDesktop(failOn?: (update: SoloCrewSpriteUpdate) => boolean) {
	let sprite: SoloCrewSprite | null = null;
	const saved: Array<SoloCrewSpriteUpdate> = [];
	return {
		saved,
		get sprite() {
			return sprite;
		},
		saveSprite: async (update: SoloCrewSpriteUpdate): Promise<SoloCrewState> => {
			if (failOn?.(update)) throw new Error('disk full');
			saved.push(update);
			const {token, ...fields} = update;
			const base: SoloCrewSprite = sprite ?? {
				name: 'Sprite',
				claudeConfig: fields.claudeConfig ?? '',
				applicationId: null,
				botId: null,
				guildId: null,
				channelId: null,
				ownerId: null,
				apiUrl: null,
				hasToken: false,
			};
			sprite = {...base, ...fields, hasToken: base.hasToken || token !== undefined};
			return {workspace: '/Users/someone/SoloCrew', claudeConfigs: [], sprite};
		},
	};
}

/** Answers like the API, recording each request: shapes as in fluxer_api's BotTestUtils. */
function fakeServer(options: {botAlreadyInGuild?: boolean; failChannelOnce?: boolean} = {}) {
	const requests: Array<{path: string; body: Record<string, unknown>}> = [];
	let failChannel = options.failChannelOnce ?? false;
	const post: SpritePost = async <T>(path: string, body: Record<string, unknown>): Promise<T> => {
		requests.push({path, body});
		if (path === '/oauth2/applications') {
			return {id: '200', bot: {id: '200', token: 'MjAw.bot-token.for-tests-only'}} as T;
		}
		if (path === '/guilds') return {id: '300'} as T;
		if (path === '/oauth2/authorize/consent') {
			if (options.botAlreadyInGuild) {
				throw new HttpError({method: 'POST', path, status: 400, body: {code: 'BOT_ALREADY_IN_GUILD'}});
			}
			return {redirect_to: 'https://chat.example.com/oauth2/authorized'} as T;
		}
		if (path === '/guilds/300/channels' || path === '/guilds/301/channels') {
			if (failChannel) {
				failChannel = false;
				throw new HttpError({method: 'POST', path, status: 500});
			}
			return {id: '400'} as T;
		}
		throw new Error(`unexpected request ${path}`);
	};
	return {post, requests};
}

describe('setUpSprite', () => {
	it('creates the bot, a community and its channel, with the API’s request shapes', async () => {
		const desktop = fakeDesktop();
		const server = fakeServer();
		const sprite = await setUpSprite(server.post, desktop, request);
		assert.deepStrictEqual(server.requests, [
			{path: '/oauth2/applications', body: {name: 'Sprite', redirect_uris: []}},
			{path: '/guilds', body: {name: 'SoloCrew'}},
			{
				path: '/oauth2/authorize/consent',
				body: {client_id: '200', scope: 'bot', guild_id: '300', permissions: '117824'},
			},
			{path: '/guilds/300/channels', body: {name: 'sprite', type: 0}},
		]);
		assert.partialDeepStrictEqual(sprite, {
			applicationId: '200',
			botId: '200',
			guildId: '300',
			channelId: '400',
			hasToken: true,
		});
		assert.deepStrictEqual(desktop.saved[1], {
			applicationId: '200',
			botId: '200',
			token: 'MjAw.bot-token.for-tests-only',
		});
	});

	it('uses an existing community without creating one', async () => {
		const server = fakeServer();
		await setUpSprite(server.post, fakeDesktop(), {...request, community: {kind: 'existing', guildId: '300'}});
		assert.ok(!server.requests.some((entry) => entry.path === '/guilds'));
	});

	it('resumes after a failed channel without a second bot or community', async () => {
		const desktop = fakeDesktop();
		const server = fakeServer({failChannelOnce: true});
		await assert.rejects(setUpSprite(server.post, desktop, request), HttpError);
		const retry = fakeServer({botAlreadyInGuild: true});
		const sprite = await setUpSprite(retry.post, desktop, request);
		assert.deepStrictEqual(
			retry.requests.map((entry) => entry.path),
			['/oauth2/authorize/consent', '/guilds/300/channels'],
		);
		assert.strictEqual(sprite.channelId, '400');
	});

	it('moves to another existing community the user picks before the channel exists', async () => {
		const desktop = fakeDesktop();
		await assert.rejects(setUpSprite(fakeServer({failChannelOnce: true}).post, desktop, request));
		const retry = fakeServer();
		await setUpSprite(retry.post, desktop, {...request, community: {kind: 'existing', guildId: '301'}});
		assert.deepStrictEqual(
			retry.requests.map((entry) => entry.path),
			['/oauth2/authorize/consent', '/guilds/301/channels'],
		);
		assert.strictEqual(desktop.sprite?.guildId, '301');
	});

	it('hands back what the Mac app could not save, and saves it first on the retry', async () => {
		let failing = true;
		const desktop = fakeDesktop((update) => failing && update.token !== undefined);
		const server = fakeServer();
		const failure = await setUpSprite(server.post, desktop, request).catch((error: unknown) => error);
		assert.ok(failure instanceof SpriteSaveError);
		assert.strictEqual(failure.message, 'Could not save the Sprite on this Mac: disk full.');
		failing = false;
		const retry = fakeServer();
		await setUpSprite(retry.post, desktop, request, {unsaved: (failure as SpriteSaveError).update});
		assert.ok(!retry.requests.some((entry) => entry.path === '/oauth2/applications'));
		assert.partialDeepStrictEqual(desktop.sprite, {applicationId: '200', hasToken: true, channelId: '400'});
	});

	it('does nothing once the Sprite has its channel', async () => {
		const desktop = fakeDesktop();
		await setUpSprite(fakeServer().post, desktop, request);
		const again = fakeServer();
		await setUpSprite(again.post, desktop, request);
		assert.deepStrictEqual(again.requests, []);
	});
});

describe('spriteApiUrl', () => {
	it('adds the Discord API version the plugin speaks', () => {
		assert.strictEqual(spriteApiUrl('https://chat.example.com/api'), 'https://chat.example.com/api/v10');
		assert.strictEqual(spriteApiUrl('https://chat.example.com/api/'), 'https://chat.example.com/api/v10');
	});
});
