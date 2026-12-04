// SPDX-License-Identifier: AGPL-3.0-or-later

// fork: points Claude's official Discord channel plugin (server.ts) at a SoloCrew server.
// The plugin always talks to Discord; this teaches it DISCORD_API_URL from its state folder's
// .env (https://<host>/api/v<n>). The server speaks Discord's v10 gateway and fills in the
// Ready and attachment fields discord.js needs (docs/spec/discord-compat.md), so only the
// address is patched. The marker is the one an older private patch script uses, so either
// side treats the other's file as already patched.

export const FLUXER_ENDPOINT_MARKER = '/*fluxer-endpoint*/';

const ENDPOINT_EDITS: ReadonlyArray<readonly [anchor: string, replacement: string]> = [
	[
		"const ENV_FILE = join(STATE_DIR, '.env')",
		`const ENV_FILE = join(STATE_DIR, '.env')
let fluxerApiUrl: string | undefined ${FLUXER_ENDPOINT_MARKER}`,
	],
	[
		// Keeps the address out of process.env, so only the state folder can set it.
		'    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2]',
		`    if (m?.[1] === 'DISCORD_API_URL') {
      fluxerApiUrl ??= m[2]
      continue
    }
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2]`,
	],
	[
		'const TOKEN = process.env.DISCORD_BOT_TOKEN',
		String.raw`const fluxerEndpoint = fluxerApiUrl?.match(/^(https:\/\/[^/\s]+\/api)\/v([0-9]+)\/?$/)
if (fluxerApiUrl !== undefined && !fluxerEndpoint) {
  process.stderr.write('discord channel: invalid DISCORD_API_URL in state .env (expected https://host/api/v<number>)\n')
  process.exit(1)
}

const TOKEN = process.env.DISCORD_BOT_TOKEN`,
	],
];

const CLIENT_OPTIONS = `  ...(fluxerEndpoint ? {
    rest: { api: fluxerEndpoint[1], version: fluxerEndpoint[2] },
    ws: { version: Number(fluxerEndpoint[2]) },
  } : {}),
`;

const CLIENT_BLOCK = /^const client = new Client\(\{\n[\s\S]*?^\}\)$/m;

export type DiscordPluginPatchResult =
	| {readonly status: 'patched'; readonly source: string}
	| {readonly status: 'already-patched'}
	| {readonly status: 'incompatible'};

function countOccurrences(source: string, needle: string): number {
	return source.split(needle).length - 1;
}

/** Patches the plugin's source, or reports why not. Either every edit applies or none does. */
export function patchDiscordPluginSource(source: string): DiscordPluginPatchResult {
	if (source.includes(FLUXER_ENDPOINT_MARKER)) return {status: 'already-patched'};
	const client = CLIENT_BLOCK.exec(source);
	if (client === null || ENDPOINT_EDITS.some(([anchor]) => countOccurrences(source, anchor) !== 1)) {
		return {status: 'incompatible'};
	}
	const closeAt = client.index + client[0].length - '})'.length;
	// The options are spread after the plugin's last option, which must end with a comma.
	if (!source.slice(0, closeAt).endsWith(',\n')) return {status: 'incompatible'};
	let patched = source.slice(0, closeAt) + CLIENT_OPTIONS + source.slice(closeAt);
	for (const [anchor, replacement] of ENDPOINT_EDITS) {
		patched = patched.replace(anchor, () => replacement);
	}
	return {status: 'patched', source: patched};
}
