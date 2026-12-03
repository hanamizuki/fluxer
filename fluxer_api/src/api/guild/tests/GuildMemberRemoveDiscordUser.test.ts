// SPDX-License-Identifier: AGPL-3.0-or-later

import {setupTestGuildWithMembers} from '@app/api/channel/tests/ChannelTestUtils';
import type {IGatewayService} from '@app/api/infrastructure/IGatewayService';
import {getGatewayService} from '@app/api/middleware/ServiceRegistry';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {HTTP_STATUS} from '@app/api/test/TestConstants';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import {afterEach, beforeEach, describe, expect, it, type MockInstance, vi} from 'vitest';

describe('Member removal and ban events for Discord client libraries', () => {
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

	const usersOf = (event: string) =>
		dispatchGuild.mock.calls
			.filter(([params]) => params.event === event)
			.map(([params]) => (params.data as {user: {id: string; username?: string}}).user);

	it('carry the whole public user when a member leaves, is kicked, banned or unbanned', async () => {
		const {owner, members, guild} = await setupTestGuildWithMembers(harness, 3);
		const [leaver, kicked, banned] = members as [(typeof members)[0], (typeof members)[0], (typeof members)[0]];
		await createBuilder(harness, leaver.token)
			.delete(`/users/@me/guilds/${guild.id}`)
			.expect(HTTP_STATUS.NO_CONTENT)
			.execute();
		await createBuilder(harness, owner.token)
			.delete(`/guilds/${guild.id}/members/${kicked.userId}`)
			.expect(HTTP_STATUS.NO_CONTENT)
			.execute();
		await createBuilder(harness, owner.token)
			.put(`/guilds/${guild.id}/bans/${banned.userId}`)
			.body({})
			.expect(HTTP_STATUS.NO_CONTENT)
			.execute();
		await createBuilder(harness, owner.token)
			.delete(`/guilds/${guild.id}/bans/${banned.userId}`)
			.expect(HTTP_STATUS.NO_CONTENT)
			.execute();

		const named = (user: {id: string}) => ({id: user.id, username: expect.any(String)});
		expect(usersOf('GUILD_MEMBER_REMOVE')).toEqual(
			[leaver, kicked, banned].map((member) => expect.objectContaining(named({id: member.userId}))),
		);
		expect(usersOf('GUILD_BAN_ADD')).toEqual([expect.objectContaining(named({id: banned.userId}))]);
		expect(usersOf('GUILD_BAN_REMOVE')).toEqual([expect.objectContaining(named({id: banned.userId}))]);
	});
});
