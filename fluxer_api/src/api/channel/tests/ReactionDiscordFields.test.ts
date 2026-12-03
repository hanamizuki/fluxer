// SPDX-License-Identifier: AGPL-3.0-or-later

import {sendChannelMessage, setupTestGuildWithMembers} from '@app/api/channel/tests/ChannelTestUtils';
import type {IGatewayService} from '@app/api/infrastructure/IGatewayService';
import {getGatewayService} from '@app/api/middleware/ServiceRegistry';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {HTTP_STATUS} from '@app/api/test/TestConstants';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import {afterEach, beforeEach, describe, expect, it, type MockInstance, vi} from 'vitest';

describe('Reaction events for Discord client libraries', () => {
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

	it('marks added and removed reactions as normal, not burst', async () => {
		const {owner, members, systemChannel} = await setupTestGuildWithMembers(harness, 1);
		const message = await sendChannelMessage(harness, owner.token, systemChannel.id, 'react to me');
		const path = `/channels/${systemChannel.id}/messages/${message.id}/reactions/${encodeURIComponent('👍')}/@me`;
		await createBuilder(harness, members[0]!.token).put(path).body(null).expect(HTTP_STATUS.NO_CONTENT).execute();
		await createBuilder(harness, members[0]!.token).delete(path).expect(HTTP_STATUS.NO_CONTENT).execute();

		await createBuilder(harness, members[0]!.token).put(path).body(null).expect(HTTP_STATUS.NO_CONTENT).execute();
		await createBuilder(harness, owner.token)
			.delete(`/channels/${systemChannel.id}/messages/${message.id}/reactions/${encodeURIComponent('👍')}`)
			.expect(HTTP_STATUS.NO_CONTENT)
			.execute();

		for (const event of ['MESSAGE_REACTION_ADD', 'MESSAGE_REACTION_REMOVE', 'MESSAGE_REACTION_REMOVE_EMOJI']) {
			const call = dispatchGuild.mock.calls.find(([params]) => params.event === event);
			expect(call?.[0].data).toMatchObject({type: 0, burst: false});
		}
	});
});
