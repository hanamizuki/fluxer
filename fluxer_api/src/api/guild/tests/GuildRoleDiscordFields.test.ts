// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {createGuild, createRole, getRoles} from '@app/api/guild/tests/GuildTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';

describe('Guild role fields for Discord client libraries', () => {
	let harness: ApiTestHarness;
	beforeEach(async () => {
		harness = await createApiTestHarness();
	});
	afterEach(async () => {
		await harness?.shutdown();
	});

	test('a role has its colour as colors and is not managed', async () => {
		const account = await createTestAccount(harness);
		const guild = await createGuild(harness, account.token, 'Roles');
		const created = await createRole(harness, account.token, guild.id, {name: 'red', color: 0xff0000});
		const role = (await getRoles(harness, account.token, guild.id)).find((r) => r.id === created.id);
		expect(role).toMatchObject({
			colors: {primary_color: 0xff0000, secondary_color: null, tertiary_color: null},
			managed: false,
		});
	});
});
