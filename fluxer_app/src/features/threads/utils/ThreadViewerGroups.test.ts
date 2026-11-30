// SPDX-License-Identifier: AGPL-3.0-or-later

import {deepStrictEqual} from 'node:assert';
import {test} from 'node:test';
import {groupThreadViewers} from './ThreadViewerGroups';

const group = (id: string) => ({type: 'group' as const, group: {id}});
const member = (userId: string) => ({type: 'member' as const, userId});
type Row = ReturnType<typeof group> | ReturnType<typeof member>;

test('keeps viewers who have not joined in the parent list groups, in row order', () => {
	const rows = new Map<number, Row>([
		[4, member('carol')],
		[0, group('mods')],
		[1, member('alice')],
		[2, group('online')],
		[3, group('offline')],
		[5, member('dave')],
		[6, member('carol')],
	]);
	deepStrictEqual(
		groupThreadViewers(rows, new Set(['alice']), () => true),
		[{id: 'offline', userIds: ['carol', 'dave']}],
	);
});

test('drops viewers the thread hides, such as non-moderators of a private thread', () => {
	const rows = new Map<number, Row>([
		[0, group('online')],
		[1, member('mod')],
		[2, member('member')],
	]);
	deepStrictEqual(
		groupThreadViewers(rows, new Set(), (userId) => userId === 'mod'),
		[{id: 'online', userIds: ['mod']}],
	);
});
