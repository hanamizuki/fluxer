// SPDX-License-Identifier: AGPL-3.0-or-later

// fork: IPC for SoloCrew's settings, on macOS only. Only the app's own top-level document may
// call it, never a message's embed, an iframe or a page a link opened, and every value the
// renderer sends is checked here. The bot token goes into the plugin's .env and never comes back.

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {requirePrivilegedRendererDocumentSender} from '@electron/main/PrivilegedRendererDocuments';
import {
	changesSpriteOwner,
	isAbsolutePathValue,
	isApiUrl,
	mergeSprite,
	readSoloCrewConfig,
	readSpriteToken,
	readSpriteUpdate,
	type SoloCrewConfig,
	type SoloCrewPaths,
	soloCrewPaths,
	writeSoloCrewConfig,
	writeSpriteEnv,
} from '@electron/main/SoloCrewHome';
import {
	attachCommand,
	checkSprite,
	spriteStatus,
	startSprite,
	stopSprite,
	tmuxTarget,
} from '@electron/main/SoloCrewSprite';
import {
	SOLOCREW_CHANNELS,
	type SoloCrewProblem,
	type SoloCrewState,
	type SoloCrewStatus,
} from '@fluxer/desktop_ipc/src/SoloCrewContract';
import {BrowserWindow, dialog, type IpcMainInvokeEvent, ipcMain, type OpenDialogOptions} from 'electron';

async function isDirectory(candidate: string): Promise<boolean> {
	return fs.stat(candidate).then(
		(stats) => stats.isDirectory(),
		() => false,
	);
}

/** ~/.claude when it exists, then the configs the user added. The disk is never searched. */
async function claudeConfigCandidates(config: SoloCrewConfig): Promise<Array<string>> {
	const defaultConfig = path.join(os.homedir(), '.claude');
	const found = (await isDirectory(defaultConfig)) ? [defaultConfig] : [];
	return [...new Set([...found, ...config.claudeConfigs])];
}

async function currentState(paths: SoloCrewPaths): Promise<SoloCrewState> {
	const config = await readSoloCrewConfig(paths);
	const hasToken = (await readSpriteToken(paths.spriteStateDir)) !== null;
	return {
		workspace: config.workspace,
		claudeConfigs: await claudeConfigCandidates(config),
		sprite: config.sprite === null ? null : {...config.sprite, hasToken},
	};
}

async function chooseFolder(event: IpcMainInvokeEvent, options: OpenDialogOptions): Promise<string | null> {
	const window = BrowserWindow.fromWebContents(event.sender);
	const result = window === null ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(window, options);
	const chosen = result.canceled ? undefined : result.filePaths[0];
	return isAbsolutePathValue(chosen) ? chosen : null;
}

// Why the last start failed, kept until a start succeeds or the user stops the Sprite: without a
// window, status alone would only say it's stopped.
let lastStartFailure: SoloCrewStatus | null = null;

const MAX_REASON_LENGTH = 300;

function failed(problem: SoloCrewProblem, reason: string | null = null): SoloCrewStatus {
	return {
		state: 'failed',
		problem,
		reason,
		lastLines: null,
		attachCommand: attachCommand(tmuxTarget()),
		runningWithoutAsking: null,
	};
}

async function start(paths: SoloCrewPaths): Promise<SoloCrewStatus> {
	let result: SoloCrewStatus;
	try {
		const config = await readSoloCrewConfig(paths);
		const sprite = config.sprite;
		const token = await readSpriteToken(paths.spriteStateDir);
		if (sprite?.apiUrl == null || sprite.ownerId === null || sprite.channelId === null || token === null) {
			result = failed('not-set-up');
		} else {
			result = await startSprite(tmuxTarget(), {
				claudeConfig: sprite.claudeConfig,
				workspace: config.workspace,
				stateDir: paths.spriteStateDir,
				token,
				apiUrl: sprite.apiUrl,
				ownerId: sprite.ownerId,
				channelId: sprite.channelId,
				skipPermissions: sprite.skipPermissions,
			});
		}
	} catch (error) {
		// Before tmux, for example the plugin's server.ts gone or the state folder not writable.
		const reason = error instanceof Error ? error.message : String(error);
		result = failed('start-error', reason.slice(0, MAX_REASON_LENGTH));
	}
	lastStartFailure = result.state === 'failed' && result.problem !== null ? result : null;
	return result;
}

async function status(): Promise<SoloCrewStatus> {
	const current = await spriteStatus(tmuxTarget());
	const down = current.state === 'stopped' || current.state === 'failed';
	// Also over an earlier window that failed: the latest start's reason is the one to act on.
	if (lastStartFailure === null || !down || current.problem !== null) return current;
	const {problem, reason, lastLines} = lastStartFailure;
	return {...current, state: 'failed', problem, reason, lastLines: current.lastLines ?? lastLines};
}

async function stop(): Promise<SoloCrewStatus> {
	lastStartFailure = null;
	return stopSprite(tmuxTarget());
}

let queue: Promise<unknown> = Promise.resolve();

/** One operation at a time, so two clicks can't open two windows or interleave config writes. */
function serialized<T>(task: () => Promise<T>): Promise<T> {
	const next = queue.then(task, task);
	queue = next.catch(() => undefined);
	return next;
}

function handle(channel: string, task: (event: IpcMainInvokeEvent, value: unknown) => Promise<unknown>): void {
	ipcMain.handle(channel, (event, value: unknown) => {
		requirePrivilegedRendererDocumentSender(event, channel);
		return serialized(() => task(event, value));
	});
}

let registered = false;

export function registerSoloCrewHandlers(): void {
	if (registered || process.platform !== 'darwin') return;
	registered = true;
	handle(SOLOCREW_CHANNELS.state, () => currentState(soloCrewPaths()));
	handle(SOLOCREW_CHANNELS.chooseWorkspace, async (event) => {
		const paths = soloCrewPaths();
		const config = await readSoloCrewConfig(paths);
		const workspace = await chooseFolder(event, {
			defaultPath: config.workspace,
			properties: ['openDirectory', 'createDirectory'],
		});
		if (workspace !== null) await writeSoloCrewConfig(paths, {...config, workspace});
		return currentState(paths);
	});
	handle(SOLOCREW_CHANNELS.addClaudeConfig, async (event) => {
		const paths = soloCrewPaths();
		const config = await readSoloCrewConfig(paths);
		const folder = await chooseFolder(event, {
			defaultPath: os.homedir(),
			properties: ['openDirectory', 'showHiddenFiles'],
		});
		if (folder !== null && !config.claudeConfigs.includes(folder)) {
			await writeSoloCrewConfig(paths, {...config, claudeConfigs: [...config.claudeConfigs, folder]});
		}
		return currentState(paths);
	});
	handle(SOLOCREW_CHANNELS.check, async (_event, value) => {
		const config = await readSoloCrewConfig(soloCrewPaths());
		const claudeConfigs = await claudeConfigCandidates(config);
		if (typeof value !== 'string' || !claudeConfigs.includes(value)) throw new Error('Unknown Claude config');
		return checkSprite(value);
	});
	handle(SOLOCREW_CHANNELS.saveSprite, async (_event, value) => {
		const paths = soloCrewPaths();
		const config = await readSoloCrewConfig(paths);
		const update = readSpriteUpdate(value, await claudeConfigCandidates(config));
		if (update === null) {
			const apiUrl = (value as {apiUrl?: unknown} | null)?.apiUrl;
			if (apiUrl !== undefined && !isApiUrl(apiUrl)) {
				throw new Error('The server’s address must use https, or http on this Mac');
			}
			throw new Error('Invalid Sprite update');
		}
		if (changesSpriteOwner(config.sprite, update)) {
			throw new Error('This Sprite was set up by another account or on another server');
		}
		const {token, ...fields} = update;
		const sprite = mergeSprite(config.sprite, fields);
		if (sprite === null) throw new Error('Choose a Claude config first');
		// The token first: a recorded bot without its token would make a retried setup create another.
		if (token !== undefined) await writeSpriteEnv(paths.spriteStateDir, token, sprite.apiUrl);
		await writeSoloCrewConfig(paths, {...config, sprite});
		return currentState(paths);
	});
	handle(SOLOCREW_CHANNELS.status, status);
	handle(SOLOCREW_CHANNELS.start, () => start(soloCrewPaths()));
	handle(SOLOCREW_CHANNELS.stop, stop);
	handle(SOLOCREW_CHANNELS.restart, async () => {
		await stop();
		return start(soloCrewPaths());
	});
}
