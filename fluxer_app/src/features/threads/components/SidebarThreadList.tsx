// SPDX-License-Identifier: AGPL-3.0-or-later

import channelItemStyles from '@app/features/app/components/layout/ChannelItem.module.css';
import {ChannelItemContent} from '@app/features/app/components/layout/ChannelItemContent';
import channelItemSurfaceStyles from '@app/features/app/components/layout/ChannelItemSurface.module.css';
import {GenericChannelItem} from '@app/features/app/components/layout/GenericChannelItem';
import type {Channel} from '@app/features/channel/models/Channel';
import Navigation from '@app/features/navigation/state/Navigation';
import ReadStates from '@app/features/read_state/state/ReadStates';
import {openThreadFullView} from '@app/features/threads/commands/ThreadNavigation';
import styles from '@app/features/threads/components/SidebarThreadList.module.css';
import {ThreadContextMenu} from '@app/features/threads/components/ThreadContextMenu';
import type {useBulkCloseThreads} from '@app/features/threads/hooks/useBulkCloseThreads';
import {useThreadMenuData} from '@app/features/threads/hooks/useThreadMenuData';
import ChannelThreads from '@app/features/threads/state/ChannelThreads';
import ThreadGuilds from '@app/features/threads/state/ThreadGuilds';
import {hasSidebarThreadActivity, isSidebarThreadUnread} from '@app/features/threads/utils/SidebarThreadActivity';
import {canPatchThread} from '@app/features/threads/utils/ThreadActionRules';
import {isThreadMutedInSidebar} from '@app/features/threads/utils/ThreadNotificationUtils';
import {Checkbox} from '@app/features/ui/checkbox/Checkbox';
import * as ContextMenuCommands from '@app/features/ui/commands/ContextMenuCommands';
import {MentionBadge} from '@app/features/ui/components/MentionBadge';
import {MenuBottomSheet} from '@app/features/ui/menu_bottom_sheet/MenuBottomSheet';
import MobileLayout from '@app/features/ui/state/MobileLayout';
import {clsx} from 'clsx';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useCallback, useState} from 'react';

interface SidebarThreadRowProps {
	thread: Channel;
	isLast: boolean;
	isSelected: boolean;
	bulkClose: ReturnType<typeof useBulkCloseThreads>;
}

const ThreadMenuSheet = observer(
	({thread, onClose, onSelectThreads}: {thread: Channel; onClose: () => void; onSelectThreads: () => void}) => {
		const {groups} = useThreadMenuData(thread, {onClose, onSelectThreads});
		return (
			<MenuBottomSheet
				isOpen={true}
				onClose={onClose}
				title={thread.name ?? undefined}
				groups={groups}
				data-flx="threads.sidebar-thread-list.thread-menu-sheet.menu-bottom-sheet"
			/>
		);
	},
);

const SidebarThreadRow = observer(({thread, isLast, isSelected, bulkClose}: SidebarThreadRowProps) => {
	const [menuOpen, setMenuOpen] = useState(false);
	const muted = isThreadMutedInSidebar(thread);
	const mentionCount = ReadStates.getMentionCount(thread.id);
	const isUnread = isSidebarThreadUnread(thread);
	const {start, toggle, selectedIds, closing} = bulkClose;
	const selecting = selectedIds !== null;
	const checked = selectedIds?.has(thread.id) ?? false;
	const selectionDisabled =
		selecting && (closing || (!checked && (thread.isArchived || !canPatchThread(thread, {archived: true}))));
	const startSelection = useCallback(() => start(thread.id), [start, thread.id]);
	const handleClick = useCallback(() => {
		if (selecting) {
			if (!selectionDisabled) toggle(thread.id);
			return;
		}
		openThreadFullView(thread);
	}, [selecting, selectionDisabled, thread, toggle]);
	const handleContextMenu = useCallback(
		(event: React.MouseEvent) => {
			event.preventDefault();
			event.stopPropagation();
			if (selecting) return;
			ContextMenuCommands.openFromEvent(event, ({onClose}) => (
				<ThreadContextMenu
					thread={thread}
					onClose={onClose}
					onSelectThreads={startSelection}
					data-flx="threads.sidebar-thread-list.sidebar-thread-row.thread-context-menu"
				/>
			));
		},
		[selecting, startSelection, thread],
	);
	return (
		<div className={styles.threadRow} data-flx="threads.sidebar-thread-list.sidebar-thread-row.thread-row">
			{isUnread && !isSelected && (
				<div
					className={channelItemStyles.unreadIndicator}
					data-flx="threads.sidebar-thread-list.sidebar-thread-row.unread-indicator"
				/>
			)}
			<div className={styles.spine} aria-hidden data-flx="threads.sidebar-thread-list.sidebar-thread-row.spine" />
			{!isLast && (
				<div
					className={styles.spineContinuation}
					aria-hidden
					data-flx="threads.sidebar-thread-list.sidebar-thread-row.spine-continuation"
				/>
			)}
			<GenericChannelItem
				containerClassName={channelItemStyles.container}
				className={clsx(
					channelItemStyles.channelItem,
					channelItemStyles.channelItemRegular,
					styles.threadItem,
					isSelected && channelItemSurfaceStyles.channelItemSurfaceSelected,
					isSelected && channelItemStyles.channelItemSelected,
					!isSelected && channelItemStyles.channelItemHoverable,
					!isSelected && (isUnread || mentionCount > 0) && channelItemStyles.channelItemHighlight,
					!isSelected && !isUnread && mentionCount === 0 && channelItemStyles.channelItemMuted,
					muted && channelItemStyles.channelItemMutedState,
				)}
				isSelected={isSelected}
				role={selecting ? 'checkbox' : undefined}
				aria-checked={selecting ? checked : undefined}
				disabled={selectionDisabled}
				aria-current={isSelected ? 'page' : undefined}
				aria-label={thread.name ?? ''}
				onClick={handleClick}
				onContextMenu={handleContextMenu}
				onLongPress={MobileLayout.enabled && !selecting ? () => setMenuOpen(true) : undefined}
				data-flx="threads.sidebar-thread-list.sidebar-thread-row.generic-channel-item.click"
			>
				<ChannelItemContent
					icon={
						selecting ? (
							<Checkbox
								aria-hidden={true}
								checked={checked}
								disabled={selectionDisabled}
								size="small"
								data-flx="threads.sidebar-thread-list.sidebar-thread-row.checkbox"
							/>
						) : undefined
					}
					name={thread.name ?? ''}
					nameClassName={styles.threadName}
					actions={
						mentionCount > 0 ? (
							<MentionBadge
								mentionCount={mentionCount}
								size="small"
								data-flx="threads.sidebar-thread-list.sidebar-thread-row.mention-badge"
							/>
						) : undefined
					}
					data-flx="threads.sidebar-thread-list.sidebar-thread-row.channel-item-content"
				/>
			</GenericChannelItem>
			{menuOpen && (
				<ThreadMenuSheet
					thread={thread}
					onClose={() => setMenuOpen(false)}
					onSelectThreads={startSelection}
					data-flx="threads.sidebar-thread-list.sidebar-thread-row.thread-menu-sheet"
				/>
			)}
		</div>
	);
});

interface SidebarThreadListProps {
	guildId: string;
	parentId: string;
	collapsed?: boolean;
	bulkClose: ReturnType<typeof useBulkCloseThreads>;
}

export const SidebarThreadList = observer(
	({guildId, parentId, collapsed = false, bulkClose}: SidebarThreadListProps) => {
		if (!ThreadGuilds.isActive(guildId)) return null;
		const selectedThreadId =
			Navigation.threadId ??
			(Navigation.channelId && ChannelThreads.hasThread(Navigation.channelId) ? Navigation.channelId : null);
		const sidebarThreads = ChannelThreads.getSidebarThreads(parentId, selectedThreadId);
		const threads = collapsed
			? sidebarThreads.filter((thread) => thread.id === selectedThreadId || hasSidebarThreadActivity(thread))
			: sidebarThreads;
		if (threads.length === 0) return null;
		return (
			<div className={styles.threadList} role="group" data-flx="threads.sidebar-thread-list.thread-list">
				{threads.map((thread, index) => (
					<SidebarThreadRow
						key={thread.id}
						thread={thread}
						isLast={index === threads.length - 1}
						isSelected={thread.id === selectedThreadId}
						bulkClose={bulkClose}
						data-flx="threads.sidebar-thread-list.sidebar-thread-row"
					/>
				))}
			</div>
		);
	},
);
