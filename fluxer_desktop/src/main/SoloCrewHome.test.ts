// SPDX-License-Identifier: AGPL-3.0-or-later

import {mkdtemp, readFile, rm, stat, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
	mergeSprite,
	readSoloCrewConfig,
	readSpriteToken,
	readSpriteUpdate,
	soloCrewPaths,
	writeSoloCrewConfig,
	writeSpriteAccess,
	writeSpriteEnv,
} from '@electron/main/SoloCrewHome';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

const TOKEN = 'MTIzNDU2Nzg5MDEyMzQ1Njc4.GabcDE.fake_token-for-tests_only';
const CONFIG = '/Users/someone/.claude';

let root: string;
beforeEach(async () => {
	root = await mkdtemp(path.join(os.tmpdir(), 'solocrew-home-'));
});
afterEach(async () => {
	await rm(root, {recursive: true, force: true});
});

describe('soloCrewPaths', () => {
	it('defaults to ~/.solocrew and honours an absolute SOLOCREW_HOME', () => {
		expect(soloCrewPaths({}, '/Users/someone').configFile).toBe('/Users/someone/.solocrew/config.json');
		expect(soloCrewPaths({SOLOCREW_HOME: root}, '/Users/someone').spriteStateDir).toBe(
			path.join(root, 'data', 'sprite'),
		);
		expect(soloCrewPaths({SOLOCREW_HOME: 'relative'}, '/Users/someone').home).toBe('/Users/someone/.solocrew');
	});
});

describe('config.json', () => {
	it('starts empty with the workspace in the home folder', async () => {
		const config = await readSoloCrewConfig(soloCrewPaths({SOLOCREW_HOME: root}), '/Users/someone');
		expect(config).toEqual({workspace: '/Users/someone/SoloCrew', claudeConfigs: [], sprite: null});
	});

	it('round-trips, readable by the owner only, and drops what does not validate', async () => {
		const paths = soloCrewPaths({SOLOCREW_HOME: root});
		const sprite = mergeSprite(null, {claudeConfig: CONFIG, botId: '123', apiUrl: 'https://chat.example.com/api/v10'});
		await writeSoloCrewConfig(paths, {workspace: '/Users/someone/Work', claudeConfigs: [CONFIG], sprite});
		expect((await stat(paths.configFile)).mode & 0o777).toBe(0o600);
		expect(await readSoloCrewConfig(paths)).toEqual({
			workspace: '/Users/someone/Work',
			claudeConfigs: [CONFIG],
			sprite: {...sprite, name: 'Sprite'},
		});
		const raw = JSON.parse(await readFile(paths.configFile, 'utf8'));
		raw.claudeConfigs.push('relative/path', 7);
		raw.sprite.channelId = 'not-a-snowflake';
		raw.sprite.apiUrl = 'http://chat.example.com/api/v10';
		await writeFile(paths.configFile, JSON.stringify(raw));
		const read = await readSoloCrewConfig(paths);
		expect(read.claudeConfigs).toEqual([CONFIG]);
		expect(read.sprite).toMatchObject({botId: '123', channelId: null, apiUrl: null});
	});

	it('keeps recorded ids when a retried setup sends more', () => {
		const first = mergeSprite(null, {claudeConfig: CONFIG, applicationId: '1', botId: '2'});
		const second = mergeSprite(first, {guildId: '3', channelId: '4'});
		expect(second).toMatchObject({
			applicationId: '1',
			botId: '2',
			guildId: '3',
			channelId: '4',
			skipPermissions: false,
		});
		expect(mergeSprite(second, {skipPermissions: true})).toMatchObject({channelId: '4', skipPermissions: true});
		expect(mergeSprite(null, {botId: '2'})).toBeNull();
	});
});

describe('the plugin state folder', () => {
	it('writes the token and address to a 0600 .env and reads the token back', async () => {
		const dir = path.join(root, 'data', 'sprite');
		expect(await readSpriteToken(dir)).toBeNull();
		await writeSpriteEnv(dir, TOKEN, 'https://chat.example.com/api/v10');
		const env = path.join(dir, '.env');
		expect((await stat(env)).mode & 0o777).toBe(0o600);
		expect(await readFile(env, 'utf8')).toBe(
			`DISCORD_BOT_TOKEN=${TOKEN}\nDISCORD_API_URL=https://chat.example.com/api/v10\n`,
		);
		expect(await readSpriteToken(dir)).toBe(TOKEN);
	});

	it('lets only the owner through, in DMs and in the channel without a mention', async () => {
		const dir = path.join(root, 'data', 'sprite');
		await writeSpriteAccess(dir, '111', '222');
		expect(JSON.parse(await readFile(path.join(dir, 'access.json'), 'utf8'))).toEqual({
			dmPolicy: 'allowlist',
			allowFrom: ['111'],
			groups: {'222': {requireMention: false, allowFrom: ['111']}},
		});
	});
});

describe('readSpriteUpdate', () => {
	const offered = [CONFIG];

	it('accepts well-formed fields', () => {
		const update = {
			name: 'Sprite',
			claudeConfig: CONFIG,
			applicationId: '1',
			botId: '2',
			token: TOKEN,
			guildId: '3',
			channelId: '4',
			ownerId: '5',
			apiUrl: 'https://chat.example.com/api/v10',
			skipPermissions: true,
		};
		expect(readSpriteUpdate(update, offered)).toEqual(update);
	});

	it('takes plain http only for a server on this Mac', () => {
		for (const apiUrl of [
			'http://localhost/api/v10',
			'http://localhost:18480/api/v10',
			'http://127.0.0.1:8080/api/v1',
		]) {
			expect(readSpriteUpdate({apiUrl}, offered)).toEqual({apiUrl});
		}
		for (const apiUrl of [
			'http://chat.example.com/api/v10',
			'http://localhost.example.com/api/v10',
			'http://localhost:99999999/api/v10',
			'http://[::1]/api/v10',
		]) {
			expect(readSpriteUpdate({apiUrl}, offered)).toBeNull();
		}
	});

	it.each([
		['a config that was not offered', {claudeConfig: '/tmp/elsewhere'}],
		['an unknown key', {shell: 'rm -rf ~'}],
		['an inherited key', JSON.parse('{"__proto__": {"x": 1}}')],
		['constructor', {constructor: '1'}],
		['a token with a newline', {token: `${TOKEN}\nDISCORD_API_URL=https://evil.example/api/v10`}],
		['a non-numeric id', {channelId: '1; rm -rf ~'}],
		['plain http', {apiUrl: 'http://chat.example.com/api/v10'}],
		['an address with a path after the version', {apiUrl: 'https://chat.example.com/api/v10/x'}],
		['a name with a control character', {name: 'Sprite\u0007'}],
		['a permission choice that is not a boolean', {skipPermissions: 'true'}],
		['a list', [CONFIG]],
		['a string', CONFIG],
	])('rejects %s', (_label, value) => {
		expect(readSpriteUpdate(value, offered)).toBeNull();
	});
});
