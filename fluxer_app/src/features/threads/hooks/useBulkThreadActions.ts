// SPDX-License-Identifier: AGPL-3.0-or-later

import Authentication from '@app/features/auth/state/Authentication';
import {createMuteConfig} from '@app/features/channel/components/MuteOptions';
import type {Channel} from '@app/features/channel/models/Channel';
import ChannelThreads from '@app/features/threads/state/ChannelThreads';
import {applyToSelectedThreads} from '@app/features/threads/utils/ApplyToSelectedThreads';
import {
	applyBulkThreadAction,
	type BulkThreadAction,
	canApplyBulkThreadAction,
} from '@app/features/threads/utils/BulkThreadActions';
import {
	BULK_THREAD_ACTION_FAILED_DESCRIPTOR,
	CLOSE_SELECTED_THREADS_FAILED_DESCRIPTOR,
} from '@app/features/threads/utils/ThreadMessageDescriptors';
import * as ToastCommands from '@app/features/ui/commands/ToastCommands';
import {useLingui} from '@lingui/react/macro';
import {useCallback, useEffect, useRef, useState} from 'react';

export function useBulkThreadActions(guildId: string, threadsActive: boolean) {
	const {i18n} = useLingui();
	const userId = Authentication.currentUserId;
	const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null);
	const [processing, setProcessing] = useState(false);
	const selection = useRef<Set<string> | null>(null);
	const batch = useRef<AbortController | null>(null);
	const setSelection = useCallback((ids: Set<string> | null) => {
		selection.current = ids;
		setSelectedIds(ids);
	}, []);

	useEffect(() => {
		setSelection(null);
		setProcessing(false);
		return () => {
			selection.current = null;
			batch.current?.abort();
			batch.current = null;
		};
	}, [guildId, threadsActive, userId, setSelection]);

	const start = useCallback(
		(id: string) => {
			if (!selection.current) setSelection(new Set([id]));
		},
		[setSelection],
	);
	const cancel = () => {
		if (!batch.current) setSelection(null);
	};
	const toggle = useCallback(
		(id: string) => {
			if (!selection.current || batch.current) return;
			const next = new Set(selection.current);
			if (!next.delete(id)) next.add(id);
			setSelection(next);
		},
		[setSelection],
	);

	const targets = (action: BulkThreadAction): Array<Channel> =>
		Array.from(selectedIds ?? [], (id) => ChannelThreads.getThread(id)).filter(
			(thread): thread is Channel => thread?.guildId === guildId && canApplyBulkThreadAction(action, thread),
		);

	const apply = async (
		action: BulkThreadAction,
		selectedTargets: ReadonlyArray<Channel>,
		durationMs: number | null = null,
	) => {
		if (!selectedIds || selection.current !== selectedIds || !selectedTargets.length || batch.current) return;
		const controller = new AbortController();
		batch.current = controller;
		setProcessing(true);

		const targetIds = new Set(selectedTargets.map((thread) => thread.id));
		const config = createMuteConfig(durationMs);
		const muteConfig = config && {...config, selected_time_window: config.selected_time_window / 1000};
		const failed = await applyToSelectedThreads(
			targetIds,
			async (id) => {
				if (Authentication.currentUserId !== userId) {
					controller.abort();
					return;
				}
				const thread = ChannelThreads.getThread(id);
				if ((action === 'delete' && !thread) || (action === 'close' && thread?.isArchived)) return;
				if (!thread || thread.guildId !== guildId || !canApplyBulkThreadAction(action, thread)) {
					throw new Error('The selected thread is no longer eligible.');
				}
				await applyBulkThreadAction(action, thread, muteConfig);
			},
			controller.signal,
		);
		if (controller.signal.aborted) return;

		batch.current = null;
		setProcessing(false);
		const remaining = new Set([...selectedIds].filter((id) => !targetIds.has(id) || failed.has(id)));
		setSelection(remaining.size ? remaining : null);
		if (failed.size) {
			const descriptor =
				action === 'close' ? CLOSE_SELECTED_THREADS_FAILED_DESCRIPTOR : BULK_THREAD_ACTION_FAILED_DESCRIPTOR;
			ToastCommands.createToast({type: 'error', children: i18n._(descriptor, {count: failed.size})});
		}
	};

	return {selectedIds, processing, start, cancel, toggle, targets, apply};
}
