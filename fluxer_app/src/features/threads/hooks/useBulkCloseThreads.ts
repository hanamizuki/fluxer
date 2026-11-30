// SPDX-License-Identifier: AGPL-3.0-or-later

import Authentication from '@app/features/auth/state/Authentication';
import {updateThread} from '@app/features/threads/commands/ThreadCommands';
import ChannelThreads from '@app/features/threads/state/ChannelThreads';
import {closeSelectedThreads} from '@app/features/threads/utils/CloseSelectedThreads';
import {CLOSE_SELECTED_THREADS_FAILED_DESCRIPTOR} from '@app/features/threads/utils/ThreadMessageDescriptors';
import * as ToastCommands from '@app/features/ui/commands/ToastCommands';
import {useLingui} from '@lingui/react/macro';
import {useCallback, useEffect, useRef, useState} from 'react';

export function useBulkCloseThreads(guildId: string, threadsActive: boolean) {
	const {i18n} = useLingui();
	const userId = Authentication.currentUserId;
	const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null);
	const [closing, setClosing] = useState(false);
	const batch = useRef<AbortController | null>(null);

	useEffect(() => {
		setSelectedIds(null);
		setClosing(false);
		return () => {
			batch.current?.abort();
			batch.current = null;
		};
	}, [guildId, threadsActive, userId]);

	const start = useCallback((id: string) => setSelectedIds(new Set([id])), []);
	const cancel = useCallback(() => setSelectedIds(null), []);
	const toggle = useCallback((id: string) => {
		setSelectedIds((previous) => {
			if (!previous) return previous;
			const next = new Set(previous);
			if (!next.delete(id)) next.add(id);
			return next;
		});
	}, []);

	const close = async () => {
		if (!selectedIds?.size || batch.current) return;
		const controller = new AbortController();
		batch.current = controller;
		setClosing(true);
		const failed = await closeSelectedThreads(
			selectedIds,
			async (id) => {
				if (Authentication.currentUserId !== userId) {
					controller.abort();
					return;
				}
				const thread = ChannelThreads.getThread(id);
				if (thread && !thread.isArchived) await updateThread(thread, {archived: true});
			},
			controller.signal,
		);
		if (controller.signal.aborted) return;
		batch.current = null;
		setClosing(false);
		setSelectedIds(failed.size ? failed : null);
		if (failed.size) {
			ToastCommands.createToast({
				type: 'error',
				children: i18n._(CLOSE_SELECTED_THREADS_FAILED_DESCRIPTOR, {count: failed.size}),
			});
		}
	};

	return {selectedIds, closing, start, cancel, toggle, close};
}
