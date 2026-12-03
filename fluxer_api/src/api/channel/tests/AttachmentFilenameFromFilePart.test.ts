// SPDX-License-Identifier: AGPL-3.0-or-later

import {sendMessageWithAttachments, setupTestGuildAndChannel} from '@app/api/channel/tests/AttachmentTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';

describe('Attachment metadata without a filename', () => {
	let harness: ApiTestHarness;
	beforeEach(async () => {
		harness = await createApiTestHarness();
	});
	afterEach(async () => {
		await harness?.shutdown();
	});

	test('takes the name of its file part, as Discord client libraries send it', async () => {
		const {account, channel} = await setupTestGuildAndChannel(harness);
		const {response, json} = await sendMessageWithAttachments(
			harness,
			account.token,
			channel.id,
			{content: 'a file', attachments: [{id: 0, description: 'notes'}]},
			[{index: 0, filename: 'notes.txt', data: Buffer.from('notes\n'), contentType: 'text/plain'}],
		);
		expect(response.status).toBe(200);
		expect(json.attachments?.[0]).toMatchObject({filename: 'notes.txt', description: 'notes'});
	});

	test('matches the file by the id as the schema reads it', async () => {
		const {account, channel} = await setupTestGuildAndChannel(harness);
		const {response, json} = await sendMessageWithAttachments(
			harness,
			account.token,
			channel.id,
			{content: 'a file', attachments: [{id: '00'}]},
			[{index: 0, filename: 'notes.txt', data: Buffer.from('notes\n'), contentType: 'text/plain'}],
		);
		expect(response.status).toBe(200);
		expect(json.attachments?.[0]?.filename).toBe('notes.txt');
	});

	test('leaves a malformed id to validation', async () => {
		const {account, channel} = await setupTestGuildAndChannel(harness);
		// {toString: 1} can't be turned into a string, so String(id) would throw.
		for (const id of [{toString: 1}, {}, 'zero', null, [0]]) {
			const {response} = await sendMessageWithAttachments(
				harness,
				account.token,
				channel.id,
				{content: 'a file', attachments: [{id}]},
				[{index: 0, filename: 'notes.txt', data: Buffer.from('notes\n'), contentType: 'text/plain'}],
			);
			expect(response.status).toBe(400);
		}
	});

	test('still refuses metadata without a filename that matches no file', async () => {
		const {account, channel} = await setupTestGuildAndChannel(harness);
		const {response} = await sendMessageWithAttachments(
			harness,
			account.token,
			channel.id,
			{content: 'a file', attachments: [{id: 1}]},
			[{index: 0, filename: 'notes.txt', data: Buffer.from('notes\n'), contentType: 'text/plain'}],
		);
		expect(response.status).toBe(400);
	});
});
