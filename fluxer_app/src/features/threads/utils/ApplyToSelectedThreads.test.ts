// SPDX-License-Identifier: AGPL-3.0-or-later

import {deepStrictEqual} from 'node:assert';
import {test} from 'node:test';
import {applyToSelectedThreads} from './ApplyToSelectedThreads';

test('continues after a failed close and retries only the failed thread', async () => {
	const attempts: Array<string> = [];
	const signal = new AbortController().signal;
	const failed = await applyToSelectedThreads(
		new Set(['first', 'second', 'third']),
		async (id) => {
			attempts.push(id);
			if (id === 'second') throw new Error('Update failed');
		},
		signal,
	);
	deepStrictEqual(attempts, ['first', 'second', 'third']);
	deepStrictEqual([...failed], ['second']);
	const retry = await applyToSelectedThreads(failed, async (id) => void attempts.push(id), signal);
	deepStrictEqual(attempts, ['first', 'second', 'third', 'second']);
	deepStrictEqual([...retry], []);
});

test('leaves remaining threads alone when the selection context changes', async () => {
	const attempts: Array<string> = [];
	const controller = new AbortController();
	await applyToSelectedThreads(
		new Set(['first', 'second']),
		async (id) => {
			attempts.push(id);
			controller.abort();
		},
		controller.signal,
	);
	deepStrictEqual(attempts, ['first']);
});
