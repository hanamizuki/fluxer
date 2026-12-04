// SPDX-License-Identifier: AGPL-3.0-or-later

// fork: SoloCrew's settings API. Only the macOS app has it; elsewhere the field is absent, so the
// web app doesn't show the settings button.

import {
	SOLOCREW_CHANNELS,
	type SoloCrewCheck,
	type SoloCrewDesktopAPI,
	type SoloCrewSpriteUpdate,
	type SoloCrewState,
	type SoloCrewStatus,
} from '@fluxer/desktop_ipc/src/SoloCrewContract';

interface SoloCrewInvoker {
	invoke: (channel: string, ...args: Array<unknown>) => Promise<unknown>;
}

export function createSoloCrewPreloadAPI(
	renderer: SoloCrewInvoker,
	platform: NodeJS.Platform = process.platform,
): {readonly soloCrew?: SoloCrewDesktopAPI} {
	if (platform !== 'darwin') return {};
	const state = (channel: string, ...args: Array<unknown>) =>
		renderer.invoke(channel, ...args) as Promise<SoloCrewState>;
	const status = (channel: string) => renderer.invoke(channel) as Promise<SoloCrewStatus>;
	return Object.freeze({
		soloCrew: Object.freeze<SoloCrewDesktopAPI>({
			state: () => state(SOLOCREW_CHANNELS.state),
			chooseWorkspace: () => state(SOLOCREW_CHANNELS.chooseWorkspace),
			addClaudeConfig: () => state(SOLOCREW_CHANNELS.addClaudeConfig),
			check: (claudeConfig: string) => renderer.invoke(SOLOCREW_CHANNELS.check, claudeConfig) as Promise<SoloCrewCheck>,
			saveSprite: (update: SoloCrewSpriteUpdate) => state(SOLOCREW_CHANNELS.saveSprite, update),
			status: () => status(SOLOCREW_CHANNELS.status),
			start: () => status(SOLOCREW_CHANNELS.start),
			stop: () => status(SOLOCREW_CHANNELS.stop),
			restart: () => status(SOLOCREW_CHANNELS.restart),
		}),
	});
}
