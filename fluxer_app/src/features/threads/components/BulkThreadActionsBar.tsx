// SPDX-License-Identifier: AGPL-3.0-or-later

import {ConfirmModal} from '@app/features/app/components/dialogs/ConfirmModal';
import styles from '@app/features/app/components/layout/ChannelListContent.module.css';
import {getMuteDurationOptions} from '@app/features/channel/components/MuteOptions';
import {CANCEL_DESCRIPTOR, MORE_OPTIONS_DESCRIPTOR} from '@app/features/i18n/utils/CommonMessageDescriptors';
import type {useBulkThreadActions} from '@app/features/threads/hooks/useBulkThreadActions';
import * as D from '@app/features/threads/utils/ThreadMessageDescriptors';
import {DataMenuRenderer} from '@app/features/ui/action_menu/DataMenuRenderer';
import {Button} from '@app/features/ui/button/Button';
import * as ContextMenuCommands from '@app/features/ui/commands/ContextMenuCommands';
import * as ModalCommands from '@app/features/ui/commands/ModalCommands';
import {modal} from '@app/features/ui/commands/ModalCommands';
import type {MenuSheetItem} from '@app/features/ui/menu_bottom_sheet/MenuBottomSheet';
import {useLingui} from '@lingui/react/macro';
import {DotsThreeIcon} from '@phosphor-icons/react';
import {observer} from 'mobx-react-lite';
import type React from 'react';

const actionGroups = [['mute', 'unmute'], ['leave'], ['lock', 'unlock'], ['delete']] as const;

const actionLabels = {
	mute: D.MUTE_THREAD_DESCRIPTOR,
	unmute: D.UNMUTE_THREAD_DESCRIPTOR,
	leave: D.LEAVE_THREAD_DESCRIPTOR,
	lock: D.LOCK_THREAD_DESCRIPTOR,
	unlock: D.UNLOCK_THREAD_DESCRIPTOR,
	delete: D.DELETE_THREAD_DESCRIPTOR,
};

export const BulkThreadActionsBar = observer(({selection}: {selection: ReturnType<typeof useBulkThreadActions>}) => {
	const {i18n} = useLingui();
	const {selectedIds, processing, targets, apply, cancel} = selection;
	if (!selectedIds) return null;

	const closeTargets = targets('close');
	const moreTargets = actionGroups.map((group) =>
		group.map((action) => ({action, threads: targets(action)})).filter(({threads}) => threads.length > 0),
	);
	const openMore = (event: React.MouseEvent<HTMLButtonElement>) => {
		ContextMenuCommands.openFromElementBottomRight(event, ({onClose}) => {
			const groups = moreTargets.map((group) => ({
				items: group.map(({action, threads}): MenuSheetItem => {
					const label = `${i18n._(actionLabels[action])} (${new Intl.NumberFormat(i18n.locale).format(threads.length)})`;
					const execute = (durationMs?: number | null) => {
						onClose();
						const deleting = action === 'delete';
						const leavingPrivate = action === 'leave' && threads.some((thread) => thread.isPrivateThread());
						if (!deleting && !leavingPrivate) {
							void apply(action, threads, durationMs);
							return;
						}
						ModalCommands.push(
							modal(() => (
								<ConfirmModal
									title={label}
									description={
										<>
											{i18n._(
												deleting ? D.BULK_DELETE_THREADS_WARNING_DESCRIPTOR : D.BULK_LEAVE_THREADS_WARNING_DESCRIPTOR,
											)}
											<ul data-flx="threads.bulk-thread-actions-bar.confirm-threads">
												{threads.map((thread) => (
													<li key={thread.id} data-flx="threads.bulk-thread-actions-bar.confirm-thread">
														{thread.name}
													</li>
												))}
											</ul>
										</>
									}
									primaryText={label}
									primaryVariant="danger"
									onPrimary={() => apply(action, threads)}
									data-flx="threads.bulk-thread-actions-bar.confirm-modal"
								/>
							)),
						);
					};
					return action === 'mute'
						? {
								label,
								items: getMuteDurationOptions(i18n).map((option) => ({
									label: option.label,
									onClick: () => execute(option.value),
								})),
							}
						: {label, danger: action === 'delete', onClick: () => execute()};
				}),
			}));
			return (
				<div data-thread-menu="true" data-flx="threads.bulk-thread-actions-bar.menu">
					<DataMenuRenderer groups={groups} data-flx="threads.bulk-thread-actions-bar.menu-renderer" />
				</div>
			);
		});
	};

	return (
		<div className={styles.bulkCloseActions} data-flx="threads.bulk-thread-actions-bar.actions">
			<Button
				small
				submitting={processing}
				disabled={!closeTargets.length}
				onClick={() => void apply('close', closeTargets)}
				data-flx="threads.bulk-thread-actions-bar.close"
			>
				{i18n._(D.CLOSE_SELECTED_THREADS_DESCRIPTOR, {count: closeTargets.length})}
			</Button>
			<Button
				small
				square
				variant="secondary"
				icon={<DotsThreeIcon size={19} data-flx="threads.bulk-thread-actions-bar.more-icon" />}
				aria-label={i18n._(MORE_OPTIONS_DESCRIPTOR)}
				aria-haspopup="menu"
				disabled={processing || !moreTargets.some((group) => group.length > 0)}
				onClick={openMore}
				data-flx="threads.bulk-thread-actions-bar.more"
			/>
			<Button
				small
				variant="secondary"
				disabled={processing}
				onClick={cancel}
				data-flx="threads.bulk-thread-actions-bar.cancel"
			>
				{i18n._(CANCEL_DESCRIPTOR)}
			</Button>
		</div>
	);
});
