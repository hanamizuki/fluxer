// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {createChannel, createGuild} from '@app/api/channel/tests/ChannelTestUtils';
import {threadsRequest} from '@app/api/channel/tests/ThreadTestUtils';
import {clearChannelThreadsTaintCacheForTesting} from '@app/api/experiment/ChannelThreadsGate';
import {ensureSessionStarted, sendMessage} from '@app/api/message/tests/MessageTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {ChannelTypes} from '@fluxer/constants/src/ChannelConstants';
import {DEFAULT_THREAD_AUTO_ARCHIVE_DURATION} from '@fluxer/constants/src/ThreadConstants';
import type {ChannelResponse} from '@fluxer/schema/src/domains/channel/ChannelSchemas';
import type {StartForumThreadResponse} from '@fluxer/schema/src/domains/channel/ForumRequestSchemas';
import type {ThreadChannelResponse} from '@fluxer/schema/src/domains/channel/ThreadRequestSchemas';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

// Discord client libraries send null for a thread setting they leave alone.
const UNSET = {auto_archive_duration: null, rate_limit_per_user: null};
const DEFAULTS = {
	rate_limit_per_user: 0,
	thread_metadata: expect.objectContaining({auto_archive_duration: DEFAULT_THREAD_AUTO_ARCHIVE_DURATION}),
};

describe('thread settings sent as null', () => {
	let harness: ApiTestHarness;

	beforeAll(async () => {
		harness = await createApiTestHarness();
	});

	beforeEach(async () => {
		await harness.reset();
		clearChannelThreadsTaintCacheForTesting();
	});

	afterAll(async () => {
		clearChannelThreadsTaintCacheForTesting();
		await harness.shutdown();
	});

	async function setup(): Promise<{token: string; guildId: string; channelId: string}> {
		const owner = await createTestAccount(harness);
		await ensureSessionStarted(harness, owner.token);
		const guild = await createGuild(harness, owner.token, 'threads');
		const channel = await createChannel(harness, owner.token, guild.id, 'general');
		return {token: owner.token, guildId: guild.id, channelId: channel.id};
	}

	it('start a thread from a message with the defaults', async () => {
		const s = await setup();
		const message = await sendMessage(harness, s.token, s.channelId, 'start here');
		const thread = await threadsRequest<ThreadChannelResponse>(harness, s.token)
			.post(`/channels/${s.channelId}/messages/${message.id}/threads`)
			.body({name: 'from message', ...UNSET})
			.expect(201)
			.execute();
		expect(thread).toMatchObject(DEFAULTS);
	});

	it('start a thread without a message with the defaults', async () => {
		const s = await setup();
		const thread = await threadsRequest<ThreadChannelResponse>(harness, s.token)
			.post(`/channels/${s.channelId}/threads`)
			.body({name: 'no message', type: ChannelTypes.PUBLIC_THREAD, ...UNSET})
			.expect(201)
			.execute();
		expect(thread).toMatchObject(DEFAULTS);
	});

	it('start a forum post with the defaults', async () => {
		const s = await setup();
		const forum = await threadsRequest<ChannelResponse>(harness, s.token)
			.post(`/guilds/${s.guildId}/channels`)
			.body({name: 'forum', type: ChannelTypes.GUILD_FORUM})
			.execute();
		const post = await threadsRequest<StartForumThreadResponse>(harness, s.token)
			.post(`/channels/${forum.id}/threads`)
			.body({name: 'post', message: {content: 'hello'}, ...UNSET})
			.expect(201)
			.execute();
		expect(post).toMatchObject(DEFAULTS);
	});
});
