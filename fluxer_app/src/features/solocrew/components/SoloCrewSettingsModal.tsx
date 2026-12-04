// SPDX-License-Identifier: AGPL-3.0-or-later

// fork: SoloCrew's settings window on the Mac: the folder the agents work in, and the Sprite,
// set up here with the user's sign-in and run by the Mac app (SoloCrewContract).

import {Routes} from '@app/app/Routes';
import * as Modal from '@app/features/app/components/dialogs/Modal';
import RuntimeConfig from '@app/features/app/state/RuntimeConfig';
import Authentication from '@app/features/auth/state/Authentication';
import Guilds from '@app/features/guild/state/Guilds';
import {
	COPY_TEXT_DESCRIPTOR,
	CREATE_DESCRIPTOR,
	TRY_AGAIN_DESCRIPTOR,
} from '@app/features/i18n/utils/CommonMessageDescriptors';
import * as RouterUtils from '@app/features/navigation/utils/RouterUtils';
import {http} from '@app/features/platform/transport/RestTransport';
import {HttpError} from '@app/features/platform/types/EndpointError';
import styles from '@app/features/solocrew/components/SoloCrewSettingsModal.module.css';
import * as M from '@app/features/solocrew/SoloCrewMessages';
import {type SpritePost, SpriteSaveError, setUpSprite, spriteApiUrl} from '@app/features/solocrew/SpriteSetup';
import {Button} from '@app/features/ui/button/Button';
import * as ModalCommands from '@app/features/ui/commands/ModalCommands';
import {CopyButton} from '@app/features/ui/components/CopyButton';
import {Input} from '@app/features/ui/components/form/FormInput';
import {Spinner} from '@app/features/ui/components/Spinner';
import {RadioGroup} from '@app/features/ui/radio_group/RadioGroup';
import {SegmentedTabs} from '@app/features/ui/segmented_tabs/SegmentedTabs';
import type {
	SoloCrewCheck,
	SoloCrewDesktopAPI,
	SoloCrewProblem,
	SoloCrewSprite,
	SoloCrewSpriteState,
	SoloCrewSpriteUpdate,
	SoloCrewState,
	SoloCrewStatus,
	SoloCrewTool,
} from '@fluxer/desktop_ipc/src/SoloCrewContract';
import type {MessageDescriptor} from '@lingui/core';
import {useLingui} from '@lingui/react/macro';
import {clsx} from 'clsx';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useCallback, useEffect, useRef, useState} from 'react';

type SettingsTab = 'folder' | 'sprite';
const NEW_COMMUNITY = 'new';
const STATUS_POLL_MS = 5000;

// Copied by the user, never run by the app.
const INSTALL_COMMANDS: Readonly<Record<SoloCrewTool, string>> = {
	tmux: 'brew install tmux',
	bun: 'brew install bun',
	claude: 'curl -fsSL https://claude.ai/install.sh | bash',
};

const STATE_LABELS: Readonly<Record<SoloCrewSpriteState, MessageDescriptor>> = {
	running: M.SPRITE_RUNNING_DESCRIPTOR,
	stopped: M.SPRITE_STOPPED_DESCRIPTOR,
	waiting: M.SPRITE_WAITING_DESCRIPTOR,
	failed: M.SPRITE_FAILED_DESCRIPTOR,
};

const PROBLEMS: Readonly<Record<SoloCrewProblem, MessageDescriptor>> = {
	'not-set-up': M.PROBLEM_NOT_SET_UP_DESCRIPTOR,
	'missing-tools': M.PROBLEM_MISSING_TOOLS_DESCRIPTOR,
	'not-logged-in': M.PROBLEM_NOT_SIGNED_IN_DESCRIPTOR,
	'plugin-install-failed': M.PROBLEM_PLUGIN_INSTALL_DESCRIPTOR,
	'plugin-incompatible': M.PROBLEM_PLUGIN_INCOMPATIBLE_DESCRIPTOR,
	'tmux-failed': M.PROBLEM_TMUX_DESCRIPTOR,
};

function isSetUp(sprite: SoloCrewSprite | null): sprite is SoloCrewSprite & {guildId: string; channelId: string} {
	return sprite?.hasToken === true && sprite.guildId !== null && sprite.channelId !== null;
}

function describeError(error: unknown): string {
	if (error instanceof HttpError) {
		const message = (error.body as {message?: unknown} | null)?.message;
		return typeof message === 'string' ? message : error.message;
	}
	return error instanceof Error ? error.message : String(error);
}

function Command({value}: {value: string}) {
	return (
		<div className={styles.command}>
			<code className={styles.commandText}>{value}</code>
			<CopyButton value={value} label={COPY_TEXT_DESCRIPTOR} />
		</div>
	);
}

interface PageProps {
	readonly desktop: SoloCrewDesktopAPI;
	readonly state: SoloCrewState;
	readonly onState: (state: SoloCrewState) => void;
}

const FolderPage = observer(({desktop, state, onState}: PageProps) => {
	const {i18n} = useLingui();
	return (
		<section className={styles.section}>
			<h3 className={styles.heading}>{i18n._(M.FOLDER_HEADING_DESCRIPTOR)}</h3>
			<p className={styles.description}>{i18n._(M.FOLDER_DESCRIPTION_DESCRIPTOR)}</p>
			<div className={styles.row}>
				<code className={styles.path}>{state.workspace}</code>
				<Button variant="secondary" small onClick={async () => onState(await desktop.chooseWorkspace())}>
					{i18n._(M.CHANGE_FOLDER_DESCRIPTOR)}
				</Button>
			</div>
		</section>
	);
});

const SpriteStatusView = observer(
	({desktop, sprite}: {desktop: SoloCrewDesktopAPI; sprite: SoloCrewSprite & {guildId: string; channelId: string}}) => {
		const {i18n} = useLingui();
		const [status, setStatus] = useState<SoloCrewStatus | null>(null);
		const [busy, setBusy] = useState(false);
		useEffect(() => {
			let active = true;
			const refresh = () =>
				desktop.status().then(
					(next) => active && setStatus(next),
					() => undefined,
				);
			void refresh();
			const timer = window.setInterval(refresh, STATUS_POLL_MS);
			return () => {
				active = false;
				window.clearInterval(timer);
			};
		}, [desktop]);
		const run = async (action: () => Promise<SoloCrewStatus>) => {
			setBusy(true);
			try {
				setStatus(await action());
			} finally {
				setBusy(false);
			}
		};
		const openChannel = () => {
			ModalCommands.pop();
			RouterUtils.transitionTo(Routes.guildChannel(sprite.guildId, sprite.channelId));
		};
		if (status === null) return <Spinner />;
		const live = status.state === 'running' || status.state === 'waiting';
		return (
			<section className={styles.section}>
				<div className={styles.row}>
					<span className={clsx(styles.dot, styles[status.state])} />
					<h3 className={styles.heading}>
						{sprite.name} · {i18n._(STATE_LABELS[status.state])}
					</h3>
				</div>
				{status.problem !== null && <p className={styles.problem}>{i18n._(PROBLEMS[status.problem])}</p>}
				<div className={styles.actions}>
					{live ? (
						<>
							<Button variant="secondary" small submitting={busy} onClick={() => run(desktop.stop)}>
								{i18n._(M.STOP_DESCRIPTOR)}
							</Button>
							<Button variant="secondary" small submitting={busy} onClick={() => run(desktop.restart)}>
								{i18n._(M.RESTART_DESCRIPTOR)}
							</Button>
						</>
					) : (
						<Button small submitting={busy} onClick={() => run(desktop.start)}>
							{i18n._(M.START_DESCRIPTOR)}
						</Button>
					)}
					<Button variant="secondary" small onClick={openChannel}>
						{i18n._(M.OPEN_CHANNEL_DESCRIPTOR)}
					</Button>
				</div>
				{status.lastLines !== null && status.lastLines !== '' && (
					<>
						<p className={styles.description}>{i18n._(M.LAST_LINES_DESCRIPTOR)}</p>
						<pre className={styles.lastLines}>{status.lastLines}</pre>
					</>
				)}
				<p className={styles.description}>{i18n._(M.ATTACH_DESCRIPTOR)}</p>
				<Command value={status.attachCommand} />
			</section>
		);
	},
);

const SpriteSetupView = observer(({desktop, state, onState}: PageProps) => {
	const {i18n} = useLingui();
	const [claudeConfig, setClaudeConfig] = useState<string | null>(
		state.sprite?.claudeConfig ?? state.claudeConfigs[0] ?? null,
	);
	const [check, setCheck] = useState<SoloCrewCheck | null>(null);
	const [checking, setChecking] = useState(false);
	const ownerId = Authentication.currentUserId;
	const ownedCommunities = Guilds.getGuilds().filter((guild) => guild.ownerId === ownerId);
	const [community, setCommunity] = useState<string>(state.sprite?.guildId ?? NEW_COMMUNITY);
	const [communityName, setCommunityName] = useState('SoloCrew');
	const [name, setName] = useState(state.sprite?.name ?? 'Sprite');
	const [settingUp, setSettingUp] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const unsaved = useRef<SoloCrewSpriteUpdate | undefined>(undefined);

	const runCheck = useCallback(
		async (folder: string) => {
			setChecking(true);
			try {
				setCheck(await desktop.check(folder));
			} catch {
				setCheck(null);
			} finally {
				setChecking(false);
			}
		},
		[desktop],
	);
	useEffect(() => {
		if (claudeConfig !== null) void runCheck(claudeConfig);
	}, [claudeConfig, runCheck]);

	const addClaudeConfig = async () => {
		const next = await desktop.addClaudeConfig();
		onState(next);
		const added = next.claudeConfigs.find((folder) => !state.claudeConfigs.includes(folder));
		if (added !== undefined) setClaudeConfig(added);
	};

	const ready =
		claudeConfig !== null &&
		ownerId !== null &&
		check !== null &&
		check.missing.length === 0 &&
		check.loggedIn === true &&
		name.trim() !== '' &&
		(community !== NEW_COMMUNITY || communityName.trim() !== '');

	const create = async () => {
		if (!ready || claudeConfig === null || ownerId === null) return;
		setError(null);
		setSettingUp(true);
		try {
			const post: SpritePost = async <T,>(path: string, body: Record<string, unknown>) =>
				(await http.post<T>(path, {body})).body;
			await setUpSprite(
				post,
				desktop,
				{
					claudeConfig,
					name: name.trim(),
					ownerId,
					apiUrl: spriteApiUrl(RuntimeConfig.apiPublicEndpoint),
					community:
						community === NEW_COMMUNITY
							? {kind: 'new', name: communityName.trim()}
							: {kind: 'existing', guildId: community},
				},
				{unsaved: unsaved.current},
			);
			unsaved.current = undefined;
			await desktop.start();
			onState(await desktop.state());
		} catch (failure) {
			if (failure instanceof SpriteSaveError) unsaved.current = failure.update;
			setError(describeError(failure));
		} finally {
			setSettingUp(false);
		}
	};

	return (
		<section className={styles.section}>
			<p className={styles.description}>{i18n._(M.SPRITE_INTRO_DESCRIPTOR)}</p>

			<h3 className={styles.heading}>{i18n._(M.CLAUDE_CONFIG_DESCRIPTOR)}</h3>
			{state.claudeConfigs.length === 0 ? (
				<p className={styles.description}>{i18n._(M.NO_CLAUDE_CONFIG_DESCRIPTOR)}</p>
			) : (
				<RadioGroup
					options={state.claudeConfigs.map((folder) => ({value: folder, name: folder}))}
					value={claudeConfig}
					onChange={setClaudeConfig}
					disabled={settingUp}
				/>
			)}
			<div className={styles.actions}>
				<Button variant="secondary" small disabled={settingUp} onClick={addClaudeConfig}>
					{i18n._(M.ADD_CLAUDE_CONFIG_DESCRIPTOR)}
				</Button>
				{claudeConfig !== null && (
					<Button
						variant="secondary"
						small
						submitting={checking}
						disabled={settingUp}
						onClick={() => runCheck(claudeConfig)}
					>
						{i18n._(M.CHECK_AGAIN_DESCRIPTOR)}
					</Button>
				)}
			</div>
			{checking && check === null && <p className={styles.description}>{i18n._(M.CHECKING_DESCRIPTOR)}</p>}
			{check !== null && check.missing.length > 0 && (
				<>
					<p className={styles.problem}>{i18n._(M.MISSING_TOOLS_DESCRIPTOR, {tools: check.missing.join(', ')})}</p>
					{check.missing.map((tool) => (
						<Command key={tool} value={INSTALL_COMMANDS[tool]} />
					))}
				</>
			)}
			{check !== null && check.loggedIn === false && (
				<>
					<p className={styles.problem}>{i18n._(M.NOT_SIGNED_IN_DESCRIPTOR)}</p>
					<Command value={check.loginCommand} />
				</>
			)}
			{check?.pluginInstalled === false && check.loggedIn === true && (
				<p className={styles.description}>{i18n._(M.PLUGIN_WILL_INSTALL_DESCRIPTOR)}</p>
			)}

			<h3 className={styles.heading}>{i18n._(M.COMMUNITY_DESCRIPTOR)}</h3>
			<RadioGroup
				options={[
					{value: NEW_COMMUNITY, name: i18n._(M.NEW_COMMUNITY_DESCRIPTOR)},
					...ownedCommunities.map((guild) => ({value: guild.id, name: guild.name})),
				]}
				value={community}
				onChange={setCommunity}
				disabled={settingUp}
			/>
			{community === NEW_COMMUNITY && (
				<Input
					label={i18n._(M.COMMUNITY_NAME_DESCRIPTOR)}
					value={communityName}
					maxLength={100}
					disabled={settingUp}
					onChange={(event: React.ChangeEvent<HTMLInputElement>) => setCommunityName(event.target.value)}
				/>
			)}
			<Input
				label={i18n._(M.SPRITE_NAME_DESCRIPTOR)}
				value={name}
				maxLength={80}
				disabled={settingUp}
				onChange={(event: React.ChangeEvent<HTMLInputElement>) => setName(event.target.value)}
			/>

			{settingUp && <p className={styles.description}>{i18n._(M.SETTING_UP_DESCRIPTOR)}</p>}
			{error !== null && <p className={styles.problem}>{i18n._(M.SETUP_FAILED_DESCRIPTOR, {error})}</p>}
			<div className={styles.actions}>
				<Button disabled={!ready} submitting={settingUp} onClick={create}>
					{i18n._(error === null ? CREATE_DESCRIPTOR : TRY_AGAIN_DESCRIPTOR)}
				</Button>
			</div>
		</section>
	);
});

export const SoloCrewSettingsModal = observer(({desktop}: {desktop: SoloCrewDesktopAPI}) => {
	const {i18n} = useLingui();
	const [tab, setTab] = useState<SettingsTab>('folder');
	const [state, setState] = useState<SoloCrewState | null>(null);
	useEffect(() => {
		void desktop.state().then(setState);
	}, [desktop]);
	let page: React.ReactNode = <Spinner />;
	if (state !== null && tab === 'folder') {
		page = <FolderPage desktop={desktop} state={state} onState={setState} />;
	} else if (state !== null && isSetUp(state.sprite)) {
		page = <SpriteStatusView desktop={desktop} sprite={state.sprite} />;
	} else if (state !== null) {
		page = <SpriteSetupView desktop={desktop} state={state} onState={setState} />;
	}
	return (
		<Modal.Root size="medium" centered data-flx="solocrew.settings-modal.modal-root">
			<Modal.Header title={i18n._(M.SOLOCREW_SETTINGS_DESCRIPTOR)} data-flx="solocrew.settings-modal.modal-header" />
			<Modal.Content data-flx="solocrew.settings-modal.modal-content">
				<Modal.ContentLayout data-flx="solocrew.settings-modal.modal-content-layout">
					<SegmentedTabs<SettingsTab>
						tabs={[
							{id: 'folder', label: i18n._(M.FOLDER_TAB_DESCRIPTOR)},
							{id: 'sprite', label: i18n._(M.SPRITE_TAB_DESCRIPTOR)},
						]}
						selectedTab={tab}
						onTabChange={setTab}
						ariaLabel={i18n._(M.SOLOCREW_SETTINGS_DESCRIPTOR)}
					/>
					{page}
				</Modal.ContentLayout>
			</Modal.Content>
		</Modal.Root>
	);
});
