// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {createTestBotAccount} from '@app/api/bot/tests/BotTestUtils';
import {Config} from '@app/api/Config';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {HTTP_STATUS} from '@app/api/test/TestConstants';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';

interface SessionData {
	resume_gateway_url: string;
	application?: {id: string; flags: number};
}

describe('RpcService session fields Discord client libraries read from READY', () => {
	let harness: ApiTestHarness;
	beforeEach(async () => {
		harness = await createApiTestHarness();
	});
	afterEach(async () => {
		await harness?.shutdown();
	});

	async function startSession(token: string): Promise<SessionData> {
		const response = await createBuilder<{data: SessionData}>(harness, '')
			.post('/test/rpc-session-init')
			.body({type: 'session', token, version: 1, ip: '127.0.0.1'})
			.expect(HTTP_STATUS.OK)
			.execute();
		return response.data;
	}

	test('gives a bot session its application and the URL to resume at', async () => {
		const bot = await createTestBotAccount(harness);
		const data = await startSession(`Bot ${bot.botToken}`);
		expect(data.resume_gateway_url).toBe(Config.endpoints.gateway);
		expect(data.application).toEqual({id: bot.appId, flags: 0});
		expect(bot.botUserId).toBe(bot.appId);
	});

	test('gives a user session the URL to resume at and no application', async () => {
		const account = await createTestAccount(harness);
		const data = await startSession(account.token);
		expect(data.resume_gateway_url).toBe(Config.endpoints.gateway);
		expect(data).not.toHaveProperty('application');
	});
});
