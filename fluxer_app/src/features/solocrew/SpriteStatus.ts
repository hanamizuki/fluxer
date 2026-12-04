// SPDX-License-Identifier: AGPL-3.0-or-later

// fork: what the Sprite page decides outside React, so it can be tested on its own.

/**
 * Calls `load` again `intervalMs` after the previous call settles, never while one is pending:
 * the Mac app answers its calls one at a time, so overlapping polls would hold up Start and Stop.
 * Returns a function that stops polling.
 */
export function pollSequentially<T>(
	load: () => Promise<T>,
	onValue: (value: T) => void,
	intervalMs: number,
): () => void {
	let active = true;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const tick = async (): Promise<void> => {
		try {
			const value = await load();
			if (active) onValue(value);
		} catch {}
		if (active) timer = setTimeout(tick, intervalMs);
	};
	void tick();
	return () => {
		active = false;
		clearTimeout(timer);
	};
}

export type PermissionNote = 'still-without-asking' | 'restart-to-apply' | 'asks-by-dm' | 'answer-in-window';

/**
 * The notes under the permission choice: a restart the running Sprite still needs (it keeps the
 * mode it started with), then, while it asks, how its requests reach the owner.
 */
export function permissionNotes(skipSaved: boolean, runningWithoutAsking: boolean | null): Array<PermissionNote> {
	const notes: Array<PermissionNote> = [];
	if (runningWithoutAsking !== null && runningWithoutAsking !== skipSaved) {
		notes.push(runningWithoutAsking ? 'still-without-asking' : 'restart-to-apply');
	}
	if (!skipSaved) notes.push('asks-by-dm', 'answer-in-window');
	return notes;
}
