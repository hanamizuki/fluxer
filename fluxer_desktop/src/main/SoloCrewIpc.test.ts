// SPDX-License-Identifier: AGPL-3.0-or-later

import {mkdtempSync, rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {mergeSprite, soloCrewPaths, writeSoloCrewConfig, writeSpriteEnv} from '@electron/main/SoloCrewHome';
import {spriteStatus, startSprite, stopSprite} from '@electron/main/SoloCrewSprite';
import {SOLOCREW_CHANNELS, type SoloCrewStatus} from '@fluxer/desktop_ipc/src/SoloCrewContract';
import {afterAll, describe, expect, it, vi} from 'vitest';

// Never the real ~/.solocrew.
const home = mkdtempSync(path.join(os.tmpdir(), 'solocrew-ipc-'));
process.env.SOLOCREW_HOME = home;

const handlers = new Map<string, (event: unknown, value?: unknown) => Promise<unknown>>();

vi.mock('electron', () => ({
	BrowserWindow: {fromWebContents: () => null},
	dialog: {showOpenDialog: vi.fn()},
	ipcMain: {
		handle: (channel: string, handler: (event: unknown, value?: unknown) => Promise<unknown>) =>
			handlers.set(channel, handler),
	},
}));
vi.mock('@electron/main/PrivilegedRendererDocuments', () => ({
	requirePrivilegedRendererDocumentSender: (event: {trusted?: boolean}, channel: string) => {
		if (!event.trusted) throw new Error(`${channel} is only reachable from a trusted top-level renderer document`);
	},
}));
vi.mock('@electron/main/SoloCrewSprite', () => ({
	attachCommand: () => 'tmux attach -t solocrew:sprite',
	checkSprite: vi.fn(),
	spriteStatus: vi.fn(),
	startSprite: vi.fn(),
	stopSprite: vi.fn(),
	tmuxTarget: () => ({socket: null, session: 'solocrew'}),
}));

const platform = Object.getOwnPropertyDescriptor(process, 'platform');
afterAll(() => {
	if (platform) Object.defineProperty(process, 'platform', platform);
	delete process.env.SOLOCREW_HOME;
	rmSync(home, {recursive: true, force: true});
});

describe('registerSoloCrewHandlers', () => {
	it('registers every channel on macOS, and each refuses a sender that is not the app itself', async () => {
		Object.defineProperty(process, 'platform', {value: 'darwin'});
		const {registerSoloCrewHandlers} = await import('@electron/main/SoloCrewIpc');
		registerSoloCrewHandlers();
		expect([...handlers.keys()].sort()).toEqual(Object.values(SOLOCREW_CHANNELS).sort());
		for (const [channel, handler] of handlers) {
			expect(() => handler({trusted: false}, {})).toThrow(/trusted top-level renderer document/);
			expect(channel).toMatch(/^solocrew:/);
		}
	});

	it('refuses a Claude config the user was never offered', async () => {
		const check = handlers.get(SOLOCREW_CHANNELS.check);
		await expect(check?.({trusted: true}, '/etc')).rejects.toThrow('Unknown Claude config');
		const save = handlers.get(SOLOCREW_CHANNELS.saveSprite);
		await expect(save?.({trusted: true}, {claudeConfig: '/etc'})).rejects.toThrow('Invalid Sprite update');
	});

	const CONFIG = path.join(home, 'claude-config');
	const API_URL = 'https://chat.example.com/api/v10';

	async function recordSprite(): Promise<void> {
		const paths = soloCrewPaths();
		const sprite = mergeSprite(null, {
			claudeConfig: CONFIG,
			applicationId: '1',
			botId: '2',
			guildId: '3',
			channelId: '4',
			ownerId: '5',
			apiUrl: API_URL,
		});
		await writeSoloCrewConfig(paths, {workspace: path.join(home, 'SoloCrew'), claudeConfigs: [CONFIG], sprite});
		await writeSpriteEnv(paths.spriteStateDir, 'MTIzNDU2Nzg5MDEyMzQ1Njc4.GabcDE.fake_token-for-tests_only', API_URL);
	}

	it('keeps a recorded bot with its account and server', async () => {
		await recordSprite();
		const save = handlers.get(SOLOCREW_CHANNELS.saveSprite);
		await expect(save?.({trusted: true}, {ownerId: '6'})).rejects.toThrow(/another account or on another server/);
		await expect(save?.({trusted: true}, {apiUrl: 'https://other.example.com/api/v10'})).rejects.toThrow(
			/another account or on another server/,
		);
		await expect(save?.({trusted: true}, {ownerId: '5', apiUrl: API_URL, ownerName: 'someone'})).resolves.toMatchObject(
			{
				sprite: {ownerId: '5', ownerName: 'someone', apiUrl: API_URL},
			},
		);
	});

	it('keeps an error thrown while starting until a start succeeds or the user stops', async () => {
		await recordSprite();
		const stopped: SoloCrewStatus = {
			state: 'stopped',
			problem: null,
			reason: null,
			lastLines: null,
			attachCommand: 'tmux attach -t solocrew:sprite',
			runningWithoutAsking: null,
		};
		vi.mocked(spriteStatus).mockResolvedValue(stopped);
		vi.mocked(startSprite).mockRejectedValueOnce(new Error("ENOENT: no such file or directory, open '/x/server.ts'"));
		const failure = {
			state: 'failed',
			problem: 'start-error',
			reason: "ENOENT: no such file or directory, open '/x/server.ts'",
		};
		await expect(handlers.get(SOLOCREW_CHANNELS.start)?.({trusted: true})).resolves.toMatchObject(failure);
		await expect(handlers.get(SOLOCREW_CHANNELS.status)?.({trusted: true})).resolves.toMatchObject(failure);
		vi.mocked(stopSprite).mockResolvedValue(stopped);
		await handlers.get(SOLOCREW_CHANNELS.stop)?.({trusted: true});
		await expect(handlers.get(SOLOCREW_CHANNELS.status)?.({trusted: true})).resolves.toEqual(stopped);
	});

	it('shows the latest start failure over an earlier window that failed', async () => {
		await recordSprite();
		const oldWindow: SoloCrewStatus = {
			state: 'failed',
			problem: null,
			reason: null,
			lastLines: 'claude exited',
			attachCommand: 'tmux attach -t solocrew:@3',
			runningWithoutAsking: null,
		};
		vi.mocked(spriteStatus).mockResolvedValue(oldWindow);
		vi.mocked(startSprite).mockResolvedValueOnce({...oldWindow, problem: 'not-logged-in', lastLines: null});
		await handlers.get(SOLOCREW_CHANNELS.start)?.({trusted: true});
		await expect(handlers.get(SOLOCREW_CHANNELS.status)?.({trusted: true})).resolves.toEqual({
			...oldWindow,
			problem: 'not-logged-in',
		});
		await handlers.get(SOLOCREW_CHANNELS.stop)?.({trusted: true});
	});
});
