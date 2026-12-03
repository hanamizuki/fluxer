// SPDX-License-Identifier: AGPL-3.0-or-later

import {Config} from '@app/api/Config';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {HTTP_STATUS} from '@app/api/test/TestConstants';
import {createBuilderWithoutAuth} from '@app/api/test/TestRequestBuilder';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';

describe('GET /gateway', () => {
	let harness: ApiTestHarness;
	beforeEach(async () => {
		harness = await createApiTestHarness();
	});
	afterEach(async () => {
		await harness?.shutdown();
	});

	test('returns the gateway URL without authorization', async () => {
		const body = await createBuilderWithoutAuth<{url: string}>(harness)
			.get('/gateway')
			.expect(HTTP_STATUS.OK)
			.execute();
		expect(body).toEqual({url: Config.endpoints.gateway});
	});
});
