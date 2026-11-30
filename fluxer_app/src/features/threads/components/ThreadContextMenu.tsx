// SPDX-License-Identifier: AGPL-3.0-or-later

import type {Channel} from '@app/features/channel/models/Channel';
import {useThreadMenuData} from '@app/features/threads/hooks/useThreadMenuData';
import {DataMenuRenderer} from '@app/features/ui/action_menu/DataMenuRenderer';
import {observer} from 'mobx-react-lite';

interface ThreadContextMenuProps {
	thread: Channel;
	onClose: () => void;
	onSelectThreads?: () => void;
}

export const ThreadContextMenu = observer(({thread, onClose, onSelectThreads}: ThreadContextMenuProps) => {
	const {groups} = useThreadMenuData(thread, {onClose, onSelectThreads});
	return (
		<div data-menu-item-icons="hidden" data-flx="threads.thread-context-menu.menu">
			<DataMenuRenderer groups={groups} data-flx="threads.thread-context-menu.data-menu-renderer" />
		</div>
	);
});
