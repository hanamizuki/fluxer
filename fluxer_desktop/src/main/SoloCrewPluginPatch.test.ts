// SPDX-License-Identifier: AGPL-3.0-or-later

import {readFileSync} from 'node:fs';
import path from 'node:path';
import {FLUXER_ENDPOINT_MARKER, patchDiscordPluginSource} from '@electron/main/SoloCrewPluginPatch';
import {transformSync} from 'esbuild';
import {describe, expect, it} from 'vitest';

const VANILLA = readFileSync(path.join(__dirname, '__fixtures__', 'discord-plugin-server.ts.txt'), 'utf8');

function patched(source: string): string {
	const result = patchDiscordPluginSource(source);
	if (result.status !== 'patched') throw new Error(`expected a patch, got ${result.status}`);
	return result.source;
}

describe('patchDiscordPluginSource', () => {
	it('teaches the plugin DISCORD_API_URL and still compiles', () => {
		const source = patched(VANILLA);
		expect(source).toContain(FLUXER_ENDPOINT_MARKER);
		expect(source).toContain("if (m?.[1] === 'DISCORD_API_URL') {");
		expect(source).toMatch(
			/partials: \[Partials\.Channel\],\n {2}\.\.\.\(fluxerEndpoint \? \{\n {4}rest: \{ api: fluxerEndpoint\[1\], version: fluxerEndpoint\[2\] \},/,
		);
		expect(source.indexOf('const fluxerEndpoint')).toBeLessThan(source.indexOf('const TOKEN'));
		expect(() => transformSync(source, {loader: 'ts'})).not.toThrow();
	});

	it('reads the API base and version out of the address', () => {
		const emitted = /fluxerApiUrl\?\.match\(\/(.+)\/\)\n/.exec(patched(VANILLA))?.[1];
		const pattern = new RegExp(emitted ?? '(missing)');
		expect('https://chat.example.com/api/v10'.match(pattern)?.slice(1)).toEqual(['https://chat.example.com/api', '10']);
		expect(pattern.test('http://chat.example.com/api/v10')).toBe(false);
		expect(pattern.test('https://chat.example.com/api')).toBe(false);
	});

	it('leaves an already patched file alone, ours or the older script’s', () => {
		expect(patchDiscordPluginSource(patched(VANILLA))).toEqual({status: 'already-patched'});
		const olderPatch = VANILLA.replace(
			"const ENV_FILE = join(STATE_DIR, '.env')",
			`const ENV_FILE = join(STATE_DIR, '.env')\nlet fluxerApiUrl: string | undefined ${FLUXER_ENDPOINT_MARKER}`,
		);
		expect(patchDiscordPluginSource(olderPatch)).toEqual({status: 'already-patched'});
	});

	it('changes nothing when an anchor is gone', () => {
		const withoutEnvLoop = VANILLA.replace(
			'    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2]',
			'    if (m) process.env[m[1]] ??= m[2]',
		);
		expect(patchDiscordPluginSource(withoutEnvLoop)).toEqual({status: 'incompatible'});
		const withoutClient = VANILLA.replace('const client = new Client({', 'const client = createClient({');
		expect(patchDiscordPluginSource(withoutClient)).toEqual({status: 'incompatible'});
		const lastOptionWithoutComma = VANILLA.replace(
			'  partials: [Partials.Channel],\n})',
			'  partials: [Partials.Channel]\n})',
		);
		expect(patchDiscordPluginSource(lastOptionWithoutComma)).toEqual({status: 'incompatible'});
	});

	it('refuses an anchor that appears twice', () => {
		const doubled = `${VANILLA}\nconst TOKEN = process.env.DISCORD_BOT_TOKEN\n`;
		expect(patchDiscordPluginSource(doubled)).toEqual({status: 'incompatible'});
	});
});
