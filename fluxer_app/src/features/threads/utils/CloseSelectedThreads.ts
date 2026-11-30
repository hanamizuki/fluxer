// SPDX-License-Identifier: AGPL-3.0-or-later

export async function closeSelectedThreads(
	threadIds: ReadonlySet<string>,
	close: (id: string) => Promise<void>,
	signal: AbortSignal,
): Promise<Set<string>> {
	const failed = new Set<string>();
	for (const id of threadIds) {
		if (signal.aborted) break;
		try {
			await close(id);
		} catch {
			failed.add(id);
		}
	}
	return failed;
}
