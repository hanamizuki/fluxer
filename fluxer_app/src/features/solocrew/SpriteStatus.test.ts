// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {describe, it, mock} from 'node:test';
import {permissionNotes, pollSequentially} from '@app/features/solocrew/SpriteStatus';

describe('pollSequentially', () => {
	it('waits for each call to settle before scheduling the next', async () => {
		mock.timers.enable({apis: ['setTimeout']});
		try {
			let calls = 0;
			let release: (value: number) => void = () => undefined;
			const seen: Array<number> = [];
			const stop = pollSequentially(
				() => {
					calls += 1;
					return new Promise<number>((resolve) => {
						release = resolve;
					});
				},
				(value) => seen.push(value),
				5000,
			);
			mock.timers.tick(20_000);
			assert.strictEqual(calls, 1, 'no second call while the first is pending');
			release(1);
			await Promise.resolve();
			await Promise.resolve();
			assert.deepStrictEqual(seen, [1]);
			mock.timers.tick(4999);
			assert.strictEqual(calls, 1);
			mock.timers.tick(1);
			assert.strictEqual(calls, 2);
			stop();
			release(2);
			await Promise.resolve();
			await Promise.resolve();
			mock.timers.tick(10_000);
			assert.deepStrictEqual(seen, [1], 'nothing after stop');
			assert.strictEqual(calls, 2);
		} finally {
			mock.timers.reset();
		}
	});
});

describe('permissionNotes', () => {
	it('says how requests reach the owner, and that a window can answer them too', () => {
		assert.deepStrictEqual(permissionNotes(false, false), ['asks-by-dm', 'answer-in-window']);
		assert.deepStrictEqual(permissionNotes(false, null), ['asks-by-dm', 'answer-in-window']);
		assert.deepStrictEqual(permissionNotes(true, true), []);
	});

	it('puts a restart the running Sprite still needs first', () => {
		assert.deepStrictEqual(permissionNotes(false, true), ['still-without-asking', 'asks-by-dm', 'answer-in-window']);
		assert.deepStrictEqual(permissionNotes(true, false), ['restart-to-apply']);
	});
});
