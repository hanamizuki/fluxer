// SPDX-License-Identifier: AGPL-3.0-or-later

interface ParentListRow {
	readonly type: 'group' | 'member';
	readonly group?: {readonly id: string};
	readonly userId?: string;
}

export interface ThreadViewerGroup {
	readonly id: string;
	readonly userIds: Array<string>;
}

// fork: the parent channel's member list holds exactly the members who can view the parent, already in Fluxer's
// groups (hoisted role, Online, Offline). Keep, in those groups, the ones who haven't joined and can view the thread.
export function groupThreadViewers(
	rows: ReadonlyMap<number, ParentListRow>,
	joinedIds: ReadonlySet<string>,
	canView: (userId: string) => boolean,
): Array<ThreadViewerGroup> {
	const groups: Array<ThreadViewerGroup> = [];
	const shown = new Set(joinedIds);
	for (const index of [...rows.keys()].sort((a, b) => a - b)) {
		const row = rows.get(index)!;
		if (row.type === 'group' && row.group) {
			groups.push({id: row.group.id, userIds: []});
		} else if (row.userId && !shown.has(row.userId) && canView(row.userId)) {
			shown.add(row.userId);
			groups.at(-1)?.userIds.push(row.userId);
		}
	}
	return groups.filter((group) => group.userIds.length > 0);
}
