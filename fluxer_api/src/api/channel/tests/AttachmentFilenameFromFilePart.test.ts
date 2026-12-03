// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	createMultipartFormData,
	sendMessageWithAttachments,
	setupTestGuildAndChannel,
} from '@app/api/channel/tests/AttachmentTestUtils';
import {THREADS_FEATURE, THREADS_FEATURE_HEADER, threadsRequest} from '@app/api/channel/tests/ThreadTestUtils';
import {clearChannelThreadsTaintCacheForTesting} from '@app/api/experiment/ChannelThreadsGate';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {ChannelTypes} from '@fluxer/constants/src/ChannelConstants';
import type {ChannelResponse} from '@fluxer/schema/src/domains/channel/ChannelSchemas';
import type {StartForumThreadResponse} from '@fluxer/schema/src/domains/channel/ForumRequestSchemas';
import type {MessageResponse} from '@fluxer/schema/src/domains/message/MessageResponseSchemas';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';

const NOTES = {index: 0, filename: 'notes.txt', data: Buffer.from('notes\n'), contentType: 'text/plain'};

describe('Attachment metadata without a filename', () => {
	let harness: ApiTestHarness;
	beforeEach(async () => {
		harness = await createApiTestHarness();
		clearChannelThreadsTaintCacheForTesting();
	});
	afterEach(async () => {
		clearChannelThreadsTaintCacheForTesting();
		await harness?.shutdown();
	});

	async function send(attachments: Array<Record<string, unknown>>) {
		const {account, channel} = await setupTestGuildAndChannel(harness);
		return sendMessageWithAttachments(harness, account.token, channel.id, {content: 'a file', attachments}, [NOTES]);
	}

	test('takes the name of its file part, as Discord client libraries send it', async () => {
		const {response, json} = await send([{id: 0, description: 'notes'}]);
		expect(response.status).toBe(200);
		expect(json.attachments?.[0]).toMatchObject({filename: 'notes.txt', description: 'notes'});
	});

	test('matches the file by the id as the schema reads it', async () => {
		const {response, json} = await send([{id: '00'}]);
		expect(response.status).toBe(200);
		expect(json.attachments?.[0]?.filename).toBe('notes.txt');
	});

	test('still refuses metadata without a filename that matches no file', async () => {
		expect((await send([{id: 1}])).response.status).toBe(400);
	});

	test('leaves a malformed id to validation', async () => {
		// {toString: 1} can't be turned into a string, so String(id) would throw.
		for (const id of [{toString: 1}, {}, 'zero', null, [0]]) {
			expect((await send([{id}])).response.status).toBe(400);
		}
	});

	test('leaves an edit to name its file after validation, so a long file name still works', async () => {
		const {account, channel} = await setupTestGuildAndChannel(harness);
		const {json: message} = await sendMessageWithAttachments(
			harness,
			account.token,
			channel.id,
			{content: 'a file', attachments: [{id: 0}]},
			[NOTES],
		);
		const longName = `${'n'.repeat(252)}.txt`;
		const {body, contentType} = createMultipartFormData({attachments: [{id: 0, description: 'renamed'}]}, [
			{...NOTES, filename: longName},
		]);
		const response = await harness.app.request(`/channels/${channel.id}/messages/${message.id}`, {
			method: 'PATCH',
			headers: {'Content-Type': contentType, Authorization: account.token, 'x-forwarded-for': '127.0.0.1'},
			body,
		});
		expect(response.status).toBe(200);
		const edited = (await response.json()) as MessageResponse;
		expect(edited.attachments?.map((attachment) => attachment.description)).toEqual(['renamed']);
	});

	test('names the attachments of a forum post too', async () => {
		const {account, guild} = await setupTestGuildAndChannel(harness);
		const forum = await threadsRequest<ChannelResponse>(harness, account.token)
			.post(`/guilds/${guild.id}/channels`)
			.body({name: 'forum', type: ChannelTypes.GUILD_FORUM})
			.execute();
		const {body, contentType} = createMultipartFormData(
			{name: 'post', message: {content: 'with a file', attachments: [{id: 0}]}},
			[NOTES],
		);
		const response = await harness.app.request(`/channels/${forum.id}/threads`, {
			method: 'POST',
			headers: {
				'Content-Type': contentType,
				Authorization: account.token,
				'x-forwarded-for': '127.0.0.1',
				[THREADS_FEATURE_HEADER]: THREADS_FEATURE,
			},
			body,
		});
		expect(response.status).toBe(201);
		const post = (await response.json()) as StartForumThreadResponse;
		expect(post.message?.attachments?.[0]?.filename).toBe('notes.txt');
	});
});
