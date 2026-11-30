// SPDX-License-Identifier: AGPL-3.0-or-later

import type {Channel} from '@app/features/channel/models/Channel';
import * as ThreadCommands from '@app/features/threads/commands/ThreadCommands';
import ThreadMemberships from '@app/features/threads/state/ThreadMemberships';
import {
	canDeleteThreadChannel,
	canLeaveThreadChannel,
	canPatchThread,
	isThreadModeratorFor,
} from '@app/features/threads/utils/ThreadActionRules';

export type BulkThreadAction = 'close' | 'mute' | 'unmute' | 'leave' | 'lock' | 'unlock' | 'delete';

export function canApplyBulkThreadAction(action: BulkThreadAction, thread: Channel): boolean {
	if (thread.isArchived) return false;
	switch (action) {
		case 'close':
			return canPatchThread(thread, {archived: true});
		case 'mute':
		case 'unmute':
			return ThreadMemberships.isMember(thread.id) && ThreadMemberships.isMuted(thread.id) === (action === 'unmute');
		case 'leave':
			return canLeaveThreadChannel(thread);
		case 'lock':
		case 'unlock': {
			const locked = action === 'lock';
			return thread.isLocked !== locked && isThreadModeratorFor(thread) && canPatchThread(thread, {locked});
		}
		case 'delete':
			return canDeleteThreadChannel(thread);
	}
}

export function applyBulkThreadAction(
	action: BulkThreadAction,
	thread: Channel,
	muteConfig: ThreadCommands.ThreadMemberSettingsBody['mute_config'],
): Promise<void> {
	switch (action) {
		case 'close':
			return ThreadCommands.updateThread(thread, {archived: true});
		case 'mute':
			return ThreadCommands.updateThreadMemberSettings(thread, {muted: true, mute_config: muteConfig});
		case 'unmute':
			return ThreadCommands.updateThreadMemberSettings(thread, {muted: false, mute_config: null});
		case 'leave':
			return ThreadCommands.leaveThread(thread);
		case 'lock':
		case 'unlock':
			return ThreadCommands.updateThread(thread, {locked: action === 'lock'});
		case 'delete':
			return ThreadCommands.deleteThread(thread);
	}
}
