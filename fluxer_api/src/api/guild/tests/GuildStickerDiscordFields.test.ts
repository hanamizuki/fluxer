// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {loadFixture} from '@app/api/channel/tests/AttachmentTestUtils';
import {getPngDataUrl} from '@app/api/emoji/tests/EmojiTestUtils';
import {createGuild} from '@app/api/guild/tests/GuildTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import type {
	GuildStickerResponse,
	GuildStickerWithUserResponse,
} from '@fluxer/schema/src/domains/guild/GuildEmojiSchemas';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';

describe('Guild sticker fields for Discord client libraries', () => {
	let harness: ApiTestHarness;
	beforeEach(async () => {
		harness = await createApiTestHarness();
	});
	afterEach(async () => {
		await harness?.shutdown();
	});

	test('a sticker is a guild sticker with its format, guild and availability', async () => {
		const account = await createTestAccount(harness);
		const guild = await createGuild(harness, account.token, 'Stickers');
		const create = (name: string, image: string) =>
			createBuilder<GuildStickerWithUserResponse>(harness, account.token)
				.post(`/guilds/${guild.id}/stickers`)
				.body({name, description: name, tags: ['wave'], image})
				.execute();
		const still = await create('still', getPngDataUrl());
		const moving = await create('moving', `data:image/gif;base64,${loadFixture('animated.gif').toString('base64')}`);
		expect(still).toMatchObject({type: 2, format_type: 1, guild_id: guild.id, available: true, tags: ['wave']});
		expect(moving).toMatchObject({animated: true, format_type: 4});
		const listed = await createBuilder<Array<GuildStickerResponse>>(harness, account.token)
			.get(`/guilds/${guild.id}/stickers`)
			.execute();
		expect(listed.find((sticker) => sticker.id === still.id)).toMatchObject({type: 2, format_type: 1});
	});
});
