// SPDX-License-Identifier: AGPL-3.0-or-later

import {getMember, setupTestGuildWithMembers} from '@app/api/guild/tests/GuildTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';

describe('Guild member flags for Discord client libraries', () => {
	let harness: ApiTestHarness;
	beforeEach(async () => {
		harness = await createApiTestHarness();
	});
	afterEach(async () => {
		await harness?.shutdown();
	});

	test('a member has flags, set to 0', async () => {
		const {owner, members, guild} = await setupTestGuildWithMembers(harness, 1);
		const member = await getMember(harness, owner.token, guild.id, members[0]!.userId);
		expect(member.flags).toBe(0);
	});
});
