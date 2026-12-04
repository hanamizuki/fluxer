// SPDX-License-Identifier: AGPL-3.0-or-later

import {mkdtempSync, rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {SOLOCREW_CHANNELS} from '@fluxer/desktop_ipc/src/SoloCrewContract';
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
});
