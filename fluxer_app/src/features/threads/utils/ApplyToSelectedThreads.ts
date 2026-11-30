// SPDX-License-Identifier: AGPL-3.0-or-later

export async function applyToSelectedThreads(
	threadIds: ReadonlySet<string>,
	apply: (id: string) => Promise<void>,
	signal: AbortSignal,
): Promise<Set<string>> {
	const failed = new Set<string>();
	for (const id of threadIds) {
		if (signal.aborted) break;
		try {
			await apply(id);
		} catch {
			failed.add(id);
		}
	}
	return failed;
}
