// SPDX-License-Identifier: AGPL-3.0-or-later

import type {GuildID, UserID} from '@app/api/BrandedTypes';
import {mapGuildMemberToResponse} from '@app/api/guild/GuildModel';
import type {IGatewayService} from '@app/api/infrastructure/IGatewayService';
import type {UserCacheService} from '@app/api/infrastructure/UserCacheService';
import {Logger} from '@app/api/Logger';
import {createRequestCache, type RequestCache} from '@app/api/middleware/RequestCacheMiddleware';
import type {GuildMember} from '@app/api/models/GuildMember';
import type {UserPartialResponse} from '@fluxer/schema/src/domains/user/UserResponseSchemas';

// The user in a member removal or ban event: the whole public user, as Discord sends it, or only
// its ID when the profile can't be looked up.
export type MemberEventUser = UserPartialResponse | {id: string};

// Callers look the user up before the action writes anything, and a failed lookup gives the ID:
// the shape of an event must never stop a removal or a ban halfway.
export async function lookUpMemberEventUser(
	userCacheService: Pick<UserCacheService, 'getUserPartialResponse'>,
	userId: UserID,
): Promise<MemberEventUser> {
	try {
		return await userCacheService.getUserPartialResponse(userId, createRequestCache());
	} catch (error) {
		Logger.warn({userId: userId.toString(), error}, 'Member event carries the user ID only: profile lookup failed');
		return {id: userId.toString()};
	}
}

export class GuildMemberEventService {
	constructor(
		private readonly gatewayService: IGatewayService,
		private readonly userCacheService: UserCacheService,
	) {}

	async dispatchGuildMemberAdd({
		member,
		requestCache,
	}: {
		member: GuildMember;
		requestCache: RequestCache;
	}): Promise<void> {
		await this.gatewayService.dispatchGuild({
			guildId: member.guildId,
			event: 'GUILD_MEMBER_ADD',
			data: await mapGuildMemberToResponse(member, this.userCacheService, requestCache),
		});
	}

	async dispatchGuildMemberUpdate({
		guildId,
		member,
		requestCache,
	}: {
		guildId: GuildID;
		member: GuildMember;
		requestCache: RequestCache;
	}): Promise<void> {
		const memberResponse = await mapGuildMemberToResponse(member, this.userCacheService, requestCache);
		await this.gatewayService.dispatchGuild({
			guildId,
			event: 'GUILD_MEMBER_UPDATE',
			data: memberResponse,
		});
	}

	lookUpUser(userId: UserID): Promise<MemberEventUser> {
		return lookUpMemberEventUser(this.userCacheService, userId);
	}

	// discord.py stops its client on a removed user without a username, so the event carries the whole user when it can.
	async dispatchGuildMemberRemove({guildId, user}: {guildId: GuildID; user: MemberEventUser}): Promise<void> {
		await this.gatewayService.dispatchGuild({guildId, event: 'GUILD_MEMBER_REMOVE', data: {user}});
	}
}
