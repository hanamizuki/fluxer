// SPDX-License-Identifier: AGPL-3.0-or-later

// fork: the Sprite's setup outlives the settings window. Only one runs at a time, and a server
// result the Mac app couldn't save yet is kept for the retry, so switching tabs or closing the
// window while it runs, or after it failed, can't lead to a second bot, community or channel.

import {HttpError} from '@app/features/platform/types/EndpointError';
import {
	type SpritePost,
	SpriteSaveError,
	type SpriteSetupRequest,
	setUpSprite,
} from '@app/features/solocrew/SpriteSetup';
import type {SoloCrewDesktopAPI, SoloCrewSpriteUpdate} from '@fluxer/desktop_ipc/src/SoloCrewContract';
import {makeAutoObservable, runInAction} from 'mobx';

export function describeSetupError(error: unknown): string {
	if (error instanceof HttpError) {
		const message = (error.body as {message?: unknown} | null)?.message;
		return typeof message === 'string' ? message : error.message;
	}
	return error instanceof Error ? error.message : String(error);
}

export class SpriteSetupState {
	running = false;
	error: string | null = null;
	private unsaved: SoloCrewSpriteUpdate | undefined = undefined;

	constructor() {
		makeAutoObservable(this, {}, {autoBind: true});
	}

	/** Sets the Sprite up and starts it. False when another setup is running or this one failed. */
	async run(
		post: SpritePost,
		desktop: Pick<SoloCrewDesktopAPI, 'saveSprite' | 'start'>,
		request: SpriteSetupRequest,
	): Promise<boolean> {
		if (this.running) return false;
		this.running = true;
		this.error = null;
		try {
			await setUpSprite(post, desktop, request, {unsaved: this.unsaved});
			runInAction(() => {
				this.unsaved = undefined;
			});
			await desktop.start();
			return true;
		} catch (failure) {
			runInAction(() => {
				if (failure instanceof SpriteSaveError) this.unsaved = failure.update;
				this.error = describeSetupError(failure);
			});
			return false;
		} finally {
			runInAction(() => {
				this.running = false;
			});
		}
	}
}

export default new SpriteSetupState();
