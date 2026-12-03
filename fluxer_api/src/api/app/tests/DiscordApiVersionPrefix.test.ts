// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {HTTP_STATUS} from '@app/api/test/TestConstants';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';

describe('API version prefixes', () => {
	let harness: ApiTestHarness;
	beforeEach(async () => {
		harness = await createApiTestHarness();
	});
	afterEach(async () => {
		await harness?.shutdown();
	});

	test('serves the same routes under /v1, /v10 and no prefix', async () => {
		const account = await createTestAccount(harness);
		const ids = [];
		for (const prefix of ['', '/v1', '/v10']) {
			const me = await createBuilder<{id: string}>(harness, account.token)
				.get(`${prefix}/users/@me`)
				.expect(HTTP_STATUS.OK)
				.execute();
			ids.push(me.id);
		}
		expect(ids).toEqual([account.userId, account.userId, account.userId]);
	});

	test('does not serve other versions', async () => {
		const account = await createTestAccount(harness);
		await createBuilder(harness, account.token).get('/v9/users/@me').expect(HTTP_STATUS.NOT_FOUND).execute();
	});
});
