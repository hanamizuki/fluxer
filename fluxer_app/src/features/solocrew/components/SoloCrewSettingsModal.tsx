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
import styles from '@app/features/solocrew/components/SoloCrewSettingsModal.module.css';
import * as M from '@app/features/solocrew/SoloCrewMessages';
import {type SpritePost, spriteApiUrl} from '@app/features/solocrew/SpriteSetup';
import spriteSetup from '@app/features/solocrew/SpriteSetupState';
import {Button} from '@app/features/ui/button/Button';
import {Checkbox} from '@app/features/ui/checkbox/Checkbox';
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
	SoloCrewState,
	SoloCrewStatus,
	SoloCrewTool,
} from '@fluxer/desktop_ipc/src/SoloCrewContract';
import type {MessageDescriptor} from '@lingui/core';
import {useLingui} from '@lingui/react/macro';
import {clsx} from 'clsx';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useCallback, useEffect, useState} from 'react';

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
	'window-taken': M.PROBLEM_WINDOW_TAKEN_DESCRIPTOR,
};

function isSetUp(sprite: SoloCrewSprite | null): sprite is SoloCrewSprite & {guildId: string; channelId: string} {
	return sprite?.hasToken === true && sprite.guildId !== null && sprite.channelId !== null;
}

function Command({value}: {value: string}) {
	return (
		<div className={styles.command}>
			<code className={styles.commandText}>{value}</code>
			<CopyButton value={value} label={COPY_TEXT_DESCRIPTOR} />
		</div>
	);
}

/** The "don't ask before each action" choice, with what it really means. */
function SkipPermissionsChoice({
	checked,
	disabled,
	onChange,
}: {
	checked: boolean;
	disabled?: boolean;
	onChange: (checked: boolean) => void;
}) {
	const {i18n} = useLingui();
	return (
		<div className={styles.choice}>
			<Checkbox checked={checked} disabled={disabled} onChange={onChange}>
				{i18n._(M.SKIP_PERMISSIONS_LABEL_DESCRIPTOR)}
			</Checkbox>
			<p className={styles.description}>{i18n._(M.SKIP_PERMISSIONS_DESCRIPTION_DESCRIPTOR)}</p>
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
	({
		desktop,
		sprite,
		onState,
	}: {
		desktop: SoloCrewDesktopAPI;
		sprite: SoloCrewSprite & {guildId: string; channelId: string};
		onState: (state: SoloCrewState) => void;
	}) => {
		const {i18n} = useLingui();
		const [status, setStatus] = useState<SoloCrewStatus | null>(null);
		const [busy, setBusy] = useState(false);
		const [permissionChanged, setPermissionChanged] = useState(false);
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
				// Every start reads the saved choice, so the reminder is done.
				setPermissionChanged(false);
			} finally {
				setBusy(false);
			}
		};
		const changePermissions = async (skipPermissions: boolean) => {
			onState(await desktop.saveSprite({skipPermissions}));
			setPermissionChanged(true);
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
				<SkipPermissionsChoice checked={sprite.skipPermissions} disabled={busy} onChange={changePermissions} />
				{permissionChanged && <p className={styles.problem}>{i18n._(M.RESTART_TO_APPLY_DESCRIPTOR)}</p>}
				{!sprite.skipPermissions && <p className={styles.description}>{i18n._(M.PERMISSION_REPLY_DESCRIPTOR)}</p>}
			</section>
		);
	},
);

/** A check result belongs to the folder it checked. */
interface FolderCheck {
	readonly folder: string;
	readonly result: SoloCrewCheck;
}

const SpriteSetupView = observer(({desktop, state, onState}: PageProps) => {
	const {i18n} = useLingui();
	const [claudeConfig, setClaudeConfig] = useState<string | null>(
		state.sprite?.claudeConfig ?? state.claudeConfigs[0] ?? null,
	);
	const [check, setCheck] = useState<FolderCheck | null>(null);
	const [checkingFolder, setCheckingFolder] = useState<string | null>(null);
	const ownerId = Authentication.currentUserId;
	const ownedCommunities = Guilds.getGuilds().filter((guild) => guild.ownerId === ownerId);
	const [community, setCommunity] = useState<string>(state.sprite?.guildId ?? NEW_COMMUNITY);
	const [communityName, setCommunityName] = useState('SoloCrew');
	const [name, setName] = useState(state.sprite?.name ?? 'Sprite');
	const [skipPermissions, setSkipPermissions] = useState(state.sprite?.skipPermissions ?? false);
	const settingUp = spriteSetup.running;

	const runCheck = useCallback(
		async (folder: string) => {
			setCheckingFolder(folder);
			try {
				setCheck({folder, result: await desktop.check(folder)});
			} catch {
				setCheck(null);
			} finally {
				setCheckingFolder((current) => (current === folder ? null : current));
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

	// Only a finished check of the folder chosen right now counts.
	const checked = checkingFolder === null && check !== null && check.folder === claudeConfig ? check.result : null;
	const ready =
		claudeConfig !== null &&
		ownerId !== null &&
		checked !== null &&
		checked.missing.length === 0 &&
		checked.loggedIn === true &&
		name.trim() !== '' &&
		(community !== NEW_COMMUNITY || communityName.trim() !== '');

	const create = async () => {
		if (!ready || claudeConfig === null || ownerId === null) return;
		const post: SpritePost = async <T,>(path: string, body: Record<string, unknown>) =>
			(await http.post<T>(path, {body})).body;
		await spriteSetup.run(post, desktop, {
			claudeConfig,
			name: name.trim(),
			ownerId,
			apiUrl: spriteApiUrl(RuntimeConfig.apiPublicEndpoint),
			community:
				community === NEW_COMMUNITY
					? {kind: 'new', name: communityName.trim()}
					: {kind: 'existing', guildId: community},
			skipPermissions,
		});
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
						submitting={checkingFolder === claudeConfig}
						disabled={settingUp}
						onClick={() => runCheck(claudeConfig)}
					>
						{i18n._(M.CHECK_AGAIN_DESCRIPTOR)}
					</Button>
				)}
			</div>
			{checked === null && claudeConfig !== null && checkingFolder !== null && (
				<p className={styles.description}>{i18n._(M.CHECKING_DESCRIPTOR)}</p>
			)}
			{checked !== null && checked.missing.length > 0 && (
				<>
					<p className={styles.problem}>{i18n._(M.MISSING_TOOLS_DESCRIPTOR, {tools: checked.missing.join(', ')})}</p>
					{checked.missing.map((tool) => (
						<Command key={tool} value={INSTALL_COMMANDS[tool]} />
					))}
				</>
			)}
			{checked !== null && checked.loggedIn === false && (
				<>
					<p className={styles.problem}>{i18n._(M.NOT_SIGNED_IN_DESCRIPTOR)}</p>
					<Command value={checked.loginCommand} />
				</>
			)}
			{checked?.pluginInstalled === false && checked.loggedIn === true && (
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
			<SkipPermissionsChoice checked={skipPermissions} disabled={settingUp} onChange={setSkipPermissions} />

			{settingUp && <p className={styles.description}>{i18n._(M.SETTING_UP_DESCRIPTOR)}</p>}
			{spriteSetup.error !== null && !settingUp && (
				<p className={styles.problem}>{i18n._(M.SETUP_FAILED_DESCRIPTOR, {error: spriteSetup.error})}</p>
			)}
			<div className={styles.actions}>
				<Button disabled={!ready || settingUp} submitting={settingUp} onClick={create}>
					{i18n._(spriteSetup.error === null ? CREATE_DESCRIPTOR : TRY_AGAIN_DESCRIPTOR)}
				</Button>
			</div>
		</section>
	);
});

export const SoloCrewSettingsModal = observer(({desktop}: {desktop: SoloCrewDesktopAPI}) => {
	const {i18n} = useLingui();
	const [tab, setTab] = useState<SettingsTab>('folder');
	const [state, setState] = useState<SoloCrewState | null>(null);
	const settingUp = spriteSetup.running;
	// Read again whenever a setup starts or ends, even one started from an earlier window.
	useEffect(() => {
		void desktop.state().then(setState, () => undefined);
	}, [desktop, settingUp]);
	let page: React.ReactNode = <Spinner />;
	if (state !== null && tab === 'folder') {
		page = <FolderPage desktop={desktop} state={state} onState={setState} />;
	} else if (state !== null && isSetUp(state.sprite) && !settingUp) {
		page = <SpriteStatusView desktop={desktop} sprite={state.sprite} onState={setState} />;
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
