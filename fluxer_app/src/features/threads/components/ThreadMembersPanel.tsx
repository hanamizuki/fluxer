// SPDX-License-Identifier: AGPL-3.0-or-later

import {OutlineFrame} from '@app/features/app/components/layout/OutlineFrame';
import Authentication from '@app/features/auth/state/Authentication';
import styles from '@app/features/channel/components/ChannelMembers.module.css';
import {MemberListContainer} from '@app/features/channel/components/MemberListContainer';
import {MemberListGroupHeader} from '@app/features/channel/components/MemberListGroupHeader';
import {MemberListItem} from '@app/features/channel/components/MemberListItem';
import {MemberListSkeleton, MemberListSkeletonVariant} from '@app/features/channel/components/MemberListSkeleton';
import type {Channel} from '@app/features/channel/models/Channel';
import Channels from '@app/features/channel/state/Channels';
import type {Guild} from '@app/features/guild/models/Guild';
import type {GuildRole} from '@app/features/guild/models/GuildRole';
import Guilds from '@app/features/guild/state/Guilds';
import {OFFLINE_DESCRIPTOR, ONLINE_DESCRIPTOR} from '@app/features/i18n/utils/CommonMessageDescriptors';
import {useMemberListSubscription} from '@app/features/member/hooks/useMemberListSubscription';
import type {GuildMember} from '@app/features/member/models/GuildMember';
import GuildMembers from '@app/features/member/state/GuildMembers';
import MemberSidebar from '@app/features/member/state/MemberSidebar';
import * as PermissionUtils from '@app/features/permissions/utils/PermissionUtils';
import LocalPresence from '@app/features/presence/state/LocalPresence';
import ThreadRoster, {type ThreadRosterMember} from '@app/features/threads/state/ThreadRoster';
import {JOINED_THREADS_DESCRIPTOR} from '@app/features/threads/utils/ThreadMessageDescriptors';
import {groupThreadViewers} from '@app/features/threads/utils/ThreadViewerGroups';
import type {User} from '@app/features/user/models/User';
import type {CustomStatus} from '@app/features/user/state/CustomStatus';
import Users from '@app/features/user/state/Users';
import * as NicknameUtils from '@app/features/user/utils/NicknameUtils';
import {Permissions} from '@fluxer/constants/src/ChannelConstants';
import {GuildOperations} from '@fluxer/constants/src/GuildConstants';
import {isOfflineStatus, type StatusType, StatusTypes} from '@fluxer/constants/src/StatusConstants';
import {isThreadModerator, withImplicitThreadBits} from '@fluxer/constants/src/ThreadPermissionUtils';
import {useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';
import {useEffect} from 'react';

function useThreadRosterSubscription(thread: Channel | undefined): void {
	const guildId = thread?.guildId;
	const threadId = thread?.id;
	useEffect(() => {
		if (!guildId || !threadId) return;
		return ThreadRoster.subscribe(guildId, threadId);
	}, [guildId, threadId]);
}

interface RosterRow {
	user: User;
	member: GuildMember | undefined;
	status: StatusType;
	mobile?: boolean;
	customStatus: CustomStatus | null;
}

interface RosterGroupProps {
	id: string;
	guildRole: GuildRole | null;
	label: string;
	members: ReadonlyArray<RosterRow>;
	thread: Channel;
	ownerId: string | null;
}

const RosterGroup = observer(({id, guildRole, label, members, thread, ownerId}: RosterGroupProps) => {
	if (members.length === 0) return null;
	return (
		<div className={styles.groupContainer} data-flx="threads.thread-members-panel.roster-group.group-container">
			<MemberListGroupHeader
				groupId={id}
				guildRole={guildRole}
				name={label}
				count={members.length}
				className={styles.groupHeader}
				data-flx="threads.thread-members-panel.roster-group.group-header"
			/>
			<div className={styles.membersList} data-flx="threads.thread-members-panel.roster-group.members-list">
				{members.map(({user, member, status, mobile, customStatus}) => (
					<MemberListItem
						key={user.id}
						user={user}
						channelId={thread.id}
						guildId={thread.guildId}
						guildMember={member}
						roleColor={member?.getColorString()}
						status={status}
						isMobile={mobile}
						customStatus={customStatus}
						isOwner={user.id === ownerId}
						disableBackdrop={true}
						data-flx="threads.thread-members-panel.roster-group.member-list-item"
					/>
				))}
			</div>
			<div className={styles.groupSpacer} data-flx="threads.thread-members-panel.roster-group.group-spacer" />
		</div>
	);
});

function resolveMembers(guildId: string | undefined, roster: ReadonlyArray<ThreadRosterMember>): Array<RosterRow> {
	const members: Array<RosterRow> = [];
	for (const entry of roster) {
		const user = Users.getUser(entry.userId);
		if (!user) continue;
		const member = guildId ? (GuildMembers.getMember(guildId, entry.userId) ?? undefined) : undefined;
		if (user.id === Authentication.currentUserId) {
			const status = LocalPresence.getStatus();
			members.push({user, member, status, customStatus: isOfflineStatus(status) ? null : LocalPresence.customStatus});
		} else {
			members.push({user, member, status: entry.status, mobile: entry.mobile, customStatus: entry.customStatus});
		}
	}
	members.sort((a, b) =>
		NicknameUtils.getNickname(a.user, guildId).localeCompare(NicknameUtils.getNickname(b.user, guildId)),
	);
	return members;
}

const STATUS_GROUP_LABELS = new Map([
	['online', ONLINE_DESCRIPTOR],
	['offline', OFFLINE_DESCRIPTOR],
]);

// fork: a private thread is visible to its members and its thread moderators, as in canViewThread.
// shortcut: roles and timeout come from GuildMembers, which can lag the member list in a passive guild (over 250
// members); compute them from the list row instead if that ever matters.
function moderatesThreads(guild: Guild, parent: Channel, userId: string): boolean {
	const permissions = PermissionUtils.computePermissions(userId, parent.toJSON(), null, null, false);
	return isThreadModerator(withImplicitThreadBits(permissions), {
		isOwner: guild.ownerId === userId,
		timedOut: GuildMembers.getMember(guild.id, userId)?.isTimedOut() ?? false,
	});
}

// fork: everyone else who can view the thread, from the parent channel's member list and in its groups.
// shortcut: only the parent list's first 100 rows are subscribed; scroll-driven ranges would be needed past that.
function viewerGroupsOf(
	thread: Channel,
	guild: Guild,
	parent: Channel,
	roster: ReadonlyArray<ThreadRosterMember>,
): Array<{id: string; rows: Array<RosterRow>}> {
	const list = MemberSidebar.getList(guild.id, parent.id);
	if (!list) return [];
	const joinedIds = new Set(roster.map((entry) => entry.userId));
	const canView = (userId: string) => !thread.isPrivateThread() || moderatesThreads(guild, parent, userId);
	return groupThreadViewers(list.rows, joinedIds, canView).map(({id, userIds}) => ({
		id,
		rows: resolveMembers(
			guild.id,
			userIds.map((userId) => ({
				userId,
				joinTimestamp: null,
				status: MemberSidebar.getPresence(guild.id, parent.id, userId) ?? StatusTypes.OFFLINE,
				mobile: MemberSidebar.isMobile(guild.id, parent.id, userId) ?? false,
				customStatus: MemberSidebar.getCustomStatus(guild.id, parent.id, userId) ?? null,
			})),
		),
	}));
}

export const ThreadMembersList = observer(({thread}: {thread: Channel}) => {
	const {i18n} = useLingui();
	useThreadRosterSubscription(thread);
	const guild = thread.guildId ? Guilds.getGuild(thread.guildId) : undefined;
	const parent = thread.parentId ? Channels.getChannel(thread.parentId) : undefined;
	const currentUserId = Authentication.currentUserId;
	// fork: gated like ChannelMembers, which subscribes the same list.
	const canListParent =
		guild != null &&
		parent != null &&
		currentUserId != null &&
		(guild.disabledOperations & GuildOperations.MEMBER_LIST_UPDATES) === 0 &&
		PermissionUtils.can(Permissions.VIEW_CHANNEL_MEMBERS, currentUserId, parent.toJSON());
	useMemberListSubscription({guildId: guild?.id ?? '', channelId: parent?.id ?? '', enabled: canListParent});
	const roster = ThreadRoster.getMembers(thread.id);
	if (!roster) {
		return (
			<MemberListSkeleton
				variant={MemberListSkeletonVariant.GUILD}
				data-flx="threads.thread-members-panel.thread-members-list.member-list-skeleton"
			/>
		);
	}
	const ownerId = guild?.ownerId ?? null;
	const viewerGroups = canListParent && guild && parent ? viewerGroupsOf(thread, guild, parent, roster) : [];
	return (
		<>
			<RosterGroup
				id="joined"
				guildRole={null}
				label={i18n._(JOINED_THREADS_DESCRIPTOR)}
				members={resolveMembers(thread.guildId, roster)}
				thread={thread}
				ownerId={ownerId}
				data-flx="threads.thread-members-panel.thread-members-list.roster-group.joined"
			/>
			{viewerGroups.map(({id, rows}) => {
				const statusLabel = STATUS_GROUP_LABELS.get(id);
				const role = statusLabel ? null : (guild?.getRole(id) ?? null);
				return (
					<RosterGroup
						key={id}
						id={id}
						guildRole={role}
						label={statusLabel ? i18n._(statusLabel) : (role?.name ?? id)}
						members={rows}
						thread={thread}
						ownerId={ownerId}
						data-flx="threads.thread-members-panel.thread-members-list.roster-group.viewers"
					/>
				);
			})}
		</>
	);
});

export const ThreadMembersPanel = observer(({thread}: {thread: Channel}) => (
	<OutlineFrame hideTopBorder sides={{left: false}} data-flx="threads.thread-members-panel.outline-frame">
		<MemberListContainer channelId={thread.id} data-flx="threads.thread-members-panel.member-list-container">
			<ThreadMembersList thread={thread} data-flx="threads.thread-members-panel.thread-members-list" />
		</MemberListContainer>
	</OutlineFrame>
));
