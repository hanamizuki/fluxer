// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {getPngDataUrl} from '@app/api/emoji/tests/EmojiTestUtils';
import {createGuild} from '@app/api/guild/tests/GuildTestUtils';
import type {IGatewayService} from '@app/api/infrastructure/IGatewayService';
import {getGatewayService} from '@app/api/middleware/ServiceRegistry';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import type {GuildEmojiWithUserResponse} from '@fluxer/schema/src/domains/guild/GuildEmojiSchemas';
import {afterEach, beforeEach, describe, expect, it, type MockInstance, vi} from 'vitest';

describe('Guild emoji for Discord client libraries', () => {
	let harness: ApiTestHarness;
	let dispatchGuild: MockInstance<IGatewayService['dispatchGuild']>;

	beforeEach(async () => {
		harness = await createApiTestHarness();
		dispatchGuild = vi.spyOn(getGatewayService(), 'dispatchGuild');
	});

	afterEach(async () => {
		dispatchGuild.mockRestore();
		await harness?.shutdown();
	});

	it('lists no roles, in responses and in emoji updates', async () => {
		const account = await createTestAccount(harness);
		const guild = await createGuild(harness, account.token, 'Emoji');
		const emoji = await createBuilder<GuildEmojiWithUserResponse>(harness, account.token)
			.post(`/guilds/${guild.id}/emojis`)
			.body({name: 'party', image: getPngDataUrl()})
			.execute();
		expect(emoji.roles).toEqual([]);
		const update = dispatchGuild.mock.calls.find(([params]) => params.event === 'GUILD_EMOJIS_UPDATE');
		expect(update).toBeDefined();
		const {emojis} = update![0].data as {emojis: Array<{roles?: Array<string>}>};
		expect(emojis.map((e) => e.roles)).toEqual([[]]);
	});
});
