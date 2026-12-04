// SPDX-License-Identifier: AGPL-3.0-or-later

// fork: SoloCrew's files on this Mac. SOLOCREW_HOME (default ~/.solocrew) holds config.json,
// with the workspace folder, the Claude configs the user added and the Sprite, and
// data/sprite/, the Discord channel plugin's state folder (.env with the bot token, access.json).

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {writeFileAtomically} from '@electron/main/AtomicFile';
import type {SoloCrewSpriteRecord, SoloCrewSpriteUpdate} from '@fluxer/desktop_ipc/src/SoloCrewContract';

export interface SoloCrewPaths {
	readonly home: string;
	readonly configFile: string;
	readonly spriteStateDir: string;
}

export interface SoloCrewConfig {
	readonly workspace: string;
	readonly claudeConfigs: ReadonlyArray<string>;
	readonly sprite: SoloCrewSpriteRecord | null;
}

const MAX_PATH_LENGTH = 1024;
const MAX_NAME_LENGTH = 80;
const SNOWFLAKE = /^[0-9]{1,20}$/;
// https anywhere; http only to this Mac, for a server running beside the app.
const API_URL = /^(?:https:\/\/[^/\s?#@\\]+|http:\/\/(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?)\/api\/v[0-9]+$/;
const BOT_TOKEN = /^[A-Za-z0-9._-]{20,256}$/;

function hasControlCharacter(value: string): boolean {
	for (let index = 0; index < value.length; index += 1) {
		const code = value.charCodeAt(index);
		if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return true;
	}
	return false;
}

export function isAbsolutePathValue(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		value.length <= MAX_PATH_LENGTH &&
		path.isAbsolute(value) &&
		!hasControlCharacter(value)
	);
}

export function isSnowflake(value: unknown): value is string {
	return typeof value === 'string' && SNOWFLAKE.test(value);
}

export function isApiUrl(value: unknown): value is string {
	return typeof value === 'string' && API_URL.test(value);
}

export function isBotToken(value: unknown): value is string {
	return typeof value === 'string' && BOT_TOKEN.test(value);
}

export function isSpriteName(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		value.trim() === value &&
		value.length > 0 &&
		value.length <= MAX_NAME_LENGTH &&
		!hasControlCharacter(value)
	);
}

const UPDATE_CHECKS: Readonly<Record<keyof SoloCrewSpriteUpdate, (value: unknown) => boolean>> = {
	skipPermissions: (value) => typeof value === 'boolean',
	name: isSpriteName,
	claudeConfig: isAbsolutePathValue,
	applicationId: isSnowflake,
	botId: isSnowflake,
	token: isBotToken,
	guildId: isSnowflake,
	channelId: isSnowflake,
	ownerId: isSnowflake,
	apiUrl: isApiUrl,
};

/** The update, or null when any key is unknown or any value is malformed, or the config isn't offered. */
export function readSpriteUpdate(value: unknown, claudeConfigs: ReadonlyArray<string>): SoloCrewSpriteUpdate | null {
	if (value == null || typeof value !== 'object' || Array.isArray(value)) return null;
	const update: Record<string, string | boolean> = {};
	for (const [key, field] of Object.entries(value)) {
		if (!Object.hasOwn(UPDATE_CHECKS, key) || !UPDATE_CHECKS[key as keyof SoloCrewSpriteUpdate](field)) return null;
		update[key] = field as string | boolean;
	}
	const {claudeConfig} = update;
	if (typeof claudeConfig === 'string' && !claudeConfigs.includes(claudeConfig)) return null;
	return update as SoloCrewSpriteUpdate;
}

export function soloCrewPaths(env: NodeJS.ProcessEnv = process.env, homedir: string = os.homedir()): SoloCrewPaths {
	const configured = env.SOLOCREW_HOME;
	const home = configured && isAbsolutePathValue(configured) ? configured : path.join(homedir, '.solocrew');
	return {
		home,
		configFile: path.join(home, 'config.json'),
		spriteStateDir: path.join(home, 'data', 'sprite'),
	};
}

export function defaultWorkspace(homedir: string = os.homedir()): string {
	return path.join(homedir, 'SoloCrew');
}

function optional<T>(value: unknown, guard: (value: unknown) => value is T): T | null {
	return guard(value) ? value : null;
}

function readSpriteRecord(value: unknown): SoloCrewSpriteRecord | null {
	if (value == null || typeof value !== 'object' || Array.isArray(value)) return null;
	const record = value as Record<string, unknown>;
	if (!isSpriteName(record.name) || !isAbsolutePathValue(record.claudeConfig)) return null;
	return {
		name: record.name,
		claudeConfig: record.claudeConfig,
		applicationId: optional(record.applicationId, isSnowflake),
		botId: optional(record.botId, isSnowflake),
		guildId: optional(record.guildId, isSnowflake),
		channelId: optional(record.channelId, isSnowflake),
		ownerId: optional(record.ownerId, isSnowflake),
		apiUrl: optional(record.apiUrl, isApiUrl),
		skipPermissions: record.skipPermissions === true,
	};
}

/** Reads config.json, dropping anything that doesn't validate. A missing file is an empty config. */
export async function readSoloCrewConfig(
	paths: SoloCrewPaths,
	homedir: string = os.homedir(),
): Promise<SoloCrewConfig> {
	let parsed: Record<string, unknown> = {};
	try {
		const value: unknown = JSON.parse(await fs.readFile(paths.configFile, 'utf8'));
		if (value != null && typeof value === 'object' && !Array.isArray(value)) parsed = value as Record<string, unknown>;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
	}
	const claudeConfigs = Array.isArray(parsed.claudeConfigs) ? parsed.claudeConfigs.filter(isAbsolutePathValue) : [];
	return {
		workspace: isAbsolutePathValue(parsed.workspace) ? parsed.workspace : defaultWorkspace(homedir),
		claudeConfigs: [...new Set(claudeConfigs)],
		sprite: readSpriteRecord(parsed.sprite),
	};
}

export async function writeSoloCrewConfig(paths: SoloCrewPaths, config: SoloCrewConfig): Promise<void> {
	await fs.mkdir(paths.home, {recursive: true, mode: 0o700});
	await writeFileAtomically(paths.configFile, `${JSON.stringify(config, null, '\t')}\n`, 0o600);
}

/** Merges an already validated update. Recorded ids stay, so a retried setup reuses the bot and channel. */
export function mergeSprite(
	current: SoloCrewSpriteRecord | null,
	update: Omit<SoloCrewSpriteUpdate, 'token'>,
): SoloCrewSpriteRecord | null {
	const claudeConfig = update.claudeConfig ?? current?.claudeConfig;
	if (claudeConfig === undefined) return current;
	const base: SoloCrewSpriteRecord = current ?? {
		name: 'Sprite',
		claudeConfig,
		applicationId: null,
		botId: null,
		guildId: null,
		channelId: null,
		ownerId: null,
		apiUrl: null,
		skipPermissions: false,
	};
	return {
		name: update.name ?? base.name,
		claudeConfig,
		applicationId: update.applicationId ?? base.applicationId,
		botId: update.botId ?? base.botId,
		guildId: update.guildId ?? base.guildId,
		channelId: update.channelId ?? base.channelId,
		ownerId: update.ownerId ?? base.ownerId,
		apiUrl: update.apiUrl ?? base.apiUrl,
		skipPermissions: update.skipPermissions ?? base.skipPermissions,
	};
}

const ENV_FILE = '.env';
const ACCESS_FILE = 'access.json';

export async function readSpriteToken(stateDir: string): Promise<string | null> {
	let text: string;
	try {
		text = await fs.readFile(path.join(stateDir, ENV_FILE), 'utf8');
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
		throw error;
	}
	const token = /^DISCORD_BOT_TOKEN=(.*)$/m.exec(text)?.[1];
	return isBotToken(token) ? token : null;
}

/** The plugin's .env: the bot token and the server's API address, readable by the owner only. */
export async function writeSpriteEnv(stateDir: string, token: string, apiUrl: string | null): Promise<void> {
	await fs.mkdir(stateDir, {recursive: true, mode: 0o700});
	const lines = [`DISCORD_BOT_TOKEN=${token}`];
	if (apiUrl !== null) lines.push(`DISCORD_API_URL=${apiUrl}`);
	await writeFileAtomically(path.join(stateDir, ENV_FILE), `${lines.join('\n')}\n`, 0o600);
}

/** Only the owner gets through: by DM, and in the Sprite's channel without having to mention it. */
export function spriteAccess(ownerId: string, channelId: string): Record<string, unknown> {
	return {
		dmPolicy: 'allowlist',
		allowFrom: [ownerId],
		groups: {[channelId]: {requireMention: false, allowFrom: [ownerId]}},
	};
}

export async function writeSpriteAccess(stateDir: string, ownerId: string, channelId: string): Promise<void> {
	await fs.mkdir(stateDir, {recursive: true, mode: 0o700});
	const contents = `${JSON.stringify(spriteAccess(ownerId, channelId), null, 2)}\n`;
	await writeFileAtomically(path.join(stateDir, ACCESS_FILE), contents, 0o600);
}
