// SPDX-License-Identifier: AGPL-3.0-or-later

// fork: the Sprite on this Mac. Checks what it needs, installs and patches Claude's Discord
// channel plugin, and runs Claude Code in tmux. Apps opened from Finder get a bare PATH, so the
// PATH comes from the user's login shell, and every command is a fixed program with an argument
// list: nothing the renderer sends is ever put into a shell string.

import {execFile} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createChildLogger} from '@electron/common/Logger';
import {writeFileAtomically} from '@electron/main/AtomicFile';
import {writeSpriteAccess, writeSpriteEnv} from '@electron/main/SoloCrewHome';
import {patchDiscordPluginSource} from '@electron/main/SoloCrewPluginPatch';
import type {
	SoloCrewCheck,
	SoloCrewProblem,
	SoloCrewSpriteState,
	SoloCrewStatus,
	SoloCrewTool,
} from '@fluxer/desktop_ipc/src/SoloCrewContract';

const logger = createChildLogger('SoloCrewSprite');

export const DISCORD_PLUGIN = 'discord@claude-plugins-official';
export const SPRITE_WINDOW = 'sprite';
const TOOLS: ReadonlyArray<SoloCrewTool> = ['tmux', 'bun', 'claude'];
const PROBE_MARK = '__solocrew_path__';
// Valid in sh, bash, zsh and fish.
const PROBE_SCRIPT = `printf '\\n${PROBE_MARK}%s\\n' "$PATH"`;
// Every tool of the plugin's MCP server (reply, threads, reactions…): answering in its channel never
// waits for approval, whatever the config's permission mode. Anything else asks as the config says.
const CHANNEL_TOOLS = 'mcp__plugin_discord_discord';
const CLAUDE = `claude --allowedTools ${CHANNEL_TOOLS} --channels plugin:${DISCORD_PLUGIN}`;
const CLAUDE_WITHOUT_ASKING = `claude --dangerously-skip-permissions --allowedTools ${CHANNEL_TOOLS} --channels plugin:${DISCORD_PLUGIN}`;
// Runs in /bin/sh once the user's login shell has set PATH, so neither the tmux server's environment
// nor the user's startup files decide the Sprite's token, config or state folder. The values come
// in SOLOCREW_* variables set by tmux, never in the script; an empty config means the default
// one, which Claude Code finds with CLAUDE_CONFIG_DIR unset. sh has no aliases or functions to
// slip flags in, and exec makes claude the login shell's own child.
const LAUNCH_SCRIPT = [
	'unset DISCORD_BOT_TOKEN DISCORD_ACCESS_MODE CLAUDE_CONFIG_DIR',
	'[ -n "$SOLOCREW_CLAUDE_CONFIG_DIR" ] && export CLAUDE_CONFIG_DIR="$SOLOCREW_CLAUDE_CONFIG_DIR"',
	'export DISCORD_STATE_DIR="$SOLOCREW_DISCORD_STATE_DIR"',
	`[ "$SOLOCREW_SKIP_PERMISSIONS" = 1 ] && exec ${CLAUDE_WITHOUT_ASKING}`,
	`exec ${CLAUDE}`,
].join('; ');
// One quoted word in sh, bash, zsh and fish alike: LAUNCH_SCRIPT has no single quote or backslash.
// When claude exits the login shell takes over, so the window stays.
export const WINDOW_SCRIPT = `/bin/sh -c '${LAUNCH_SCRIPT}'; exec "$SHELL" -l`;
const LAST_LINES = 12;
// Set on the windows the app opens; a window without it is never treated as the Sprite or closed.
const OWNER_OPTION = '@solocrew_sprite';

export interface TmuxTarget {
	readonly socket: string | null;
	readonly session: string;
}

const TMUX_NAME = /^[A-Za-z0-9_-]{1,64}$/;

/** SOLOCREW_TMUX_SOCKET and SOLOCREW_TMUX_SESSION let a test run beside a real Sprite. */
export function tmuxTarget(env: NodeJS.ProcessEnv = process.env): TmuxTarget {
	const socket = env.SOLOCREW_TMUX_SOCKET;
	const session = env.SOLOCREW_TMUX_SESSION;
	return {
		socket: socket && TMUX_NAME.test(socket) ? socket : null,
		session: session && TMUX_NAME.test(session) ? session : 'solocrew',
	};
}

/** Targets the app's window by its ID when there is one, so a renamed window still opens. */
export function attachCommand(target: TmuxTarget, windowId: string | null = null): string {
	const socket = target.socket === null ? '' : ` -L ${target.socket}`;
	return `tmux${socket} attach -t ${target.session}:${windowId ?? SPRITE_WINDOW}`;
}

function tmuxArgs(target: TmuxTarget, ...args: Array<string>): Array<string> {
	return target.socket === null ? args : ['-L', target.socket, ...args];
}

export function isDefaultClaudeConfig(claudeConfig: string, homedir: string = os.homedir()): boolean {
	return path.resolve(claudeConfig) === path.join(homedir, '.claude');
}

/**
 * The environment claude runs with. The default config is left unset rather than named:
 * Claude Code keys its login on whether CLAUDE_CONFIG_DIR is set.
 */
export function claudeEnvironment(claudeConfig: string, homedir: string = os.homedir()): Record<string, string> {
	return isDefaultClaudeConfig(claudeConfig, homedir) ? {} : {CLAUDE_CONFIG_DIR: claudeConfig};
}

export interface SpriteLaunch {
	readonly shell: string;
	readonly claudeConfig: string;
	readonly stateDir: string;
	readonly workspace: string;
	readonly skipPermissions: boolean;
}

/**
 * tmux arguments that open the Sprite's window, in a new session or beside the session's other
 * windows, printing the new window's ID.
 */
export function spriteWindowArgs(target: TmuxTarget, launch: SpriteLaunch, sessionExists: boolean): Array<string> {
	const placement = sessionExists
		? ['new-window', '-d', '-t', `=${target.session}:`, '-n', SPRITE_WINDOW]
		: ['new-session', '-d', '-s', target.session, '-n', SPRITE_WINDOW];
	const environment = {
		SOLOCREW_CLAUDE_CONFIG_DIR: claudeEnvironment(launch.claudeConfig).CLAUDE_CONFIG_DIR ?? '',
		SOLOCREW_DISCORD_STATE_DIR: launch.stateDir,
		SOLOCREW_SKIP_PERMISSIONS: launch.skipPermissions ? '1' : '0',
	};
	return [
		...placement,
		'-P',
		'-F',
		'#{window_id}',
		// tmux expands formats in -c, so a # in the folder's name has to be doubled.
		'-c',
		launch.workspace.replaceAll('#', '##'),
		...Object.entries(environment).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
		'--',
		launch.shell,
		'-l',
		'-i',
		'-c',
		WINDOW_SCRIPT,
	];
}

interface RunResult {
	readonly code: number | null;
	readonly stdout: string;
	readonly stderr: string;
}

function run(
	file: string,
	args: ReadonlyArray<string>,
	env: NodeJS.ProcessEnv,
	timeoutMs: number,
	cwd?: string,
): Promise<RunResult> {
	return new Promise((resolve) => {
		const child = execFile(
			file,
			args,
			{env, cwd, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024},
			(error, stdout, stderr) => {
				let code: number | null = 0;
				if (error != null) code = typeof error.code === 'number' ? error.code : null;
				resolve({code, stdout: String(stdout), stderr: String(stderr)});
			},
		);
		child.stdin?.end();
	});
}

export function loginShell(): string {
	const candidates = [os.userInfo().shell, process.env.SHELL, '/bin/zsh'];
	return candidates.find((shell): shell is string => typeof shell === 'string' && path.isAbsolute(shell)) ?? '/bin/zsh';
}

export function parseProbedPath(stdout: string): string | null {
	const line = stdout.split('\n').find((candidate) => candidate.startsWith(PROBE_MARK));
	const value = line?.slice(PROBE_MARK.length).trim();
	return value ? value : null;
}

async function findOnPath(tool: string, searchPath: string): Promise<string | null> {
	for (const directory of searchPath.split(':')) {
		if (!path.isAbsolute(directory)) continue;
		const candidate = path.join(directory, tool);
		try {
			await fs.access(candidate, fs.constants.X_OK);
			if ((await fs.stat(candidate)).isFile()) return candidate;
		} catch {}
	}
	return null;
}

interface Toolchain {
	readonly shell: string;
	readonly path: string;
	readonly tools: Readonly<Record<SoloCrewTool, string | null>>;
}

async function resolveToolchain(): Promise<Toolchain> {
	const shell = loginShell();
	// Interactive too, because that's where installers such as bun's put their PATH line.
	const probe = await run(
		shell,
		['-l', '-i', '-c', PROBE_SCRIPT],
		{...process.env, SOLOCREW_RESOLVING_ENVIRONMENT: '1'},
		15_000,
	);
	const searchPath = parseProbedPath(probe.stdout) ?? process.env.PATH ?? '/usr/bin:/bin';
	const found = await Promise.all(TOOLS.map((tool) => findOnPath(tool, searchPath)));
	const tools = Object.fromEntries(TOOLS.map((tool, index) => [tool, found[index]])) as Record<
		SoloCrewTool,
		string | null
	>;
	lastToolchain = {at: Date.now(), toolchain: {shell, path: searchPath, tools}};
	return lastToolchain.toolchain;
}

const STATUS_PROBE_TTL_MS = 60_000;
let lastToolchain: {readonly at: number; readonly toolchain: Toolchain} | null = null;

/** Status polls reuse a recent probe rather than start a login shell every few seconds. */
async function recentToolchain(): Promise<Toolchain> {
	const recent = lastToolchain;
	if (recent !== null && Date.now() - recent.at < STATUS_PROBE_TTL_MS && recent.toolchain.tools.tmux !== null) {
		return recent.toolchain;
	}
	return resolveToolchain();
}

function toolEnvironment(toolchain: Toolchain, claudeConfig: string): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = {...process.env, PATH: toolchain.path};
	delete env.CLAUDE_CONFIG_DIR;
	return {...env, ...claudeEnvironment(claudeConfig)};
}

async function claudeLoggedIn(claude: string, env: NodeJS.ProcessEnv): Promise<boolean> {
	const result = await run(claude, ['auth', 'status'], env, 30_000);
	try {
		return (JSON.parse(result.stdout) as {loggedIn?: unknown}).loggedIn === true;
	} catch {
		return false;
	}
}

interface InstalledPlugin {
	readonly installPath: string;
	readonly enabled: boolean;
}

/** The Discord plugin as `claude plugin list` sees it from `cwd`; an entry enabled there wins. */
async function installedDiscordPlugin(
	claude: string,
	env: NodeJS.ProcessEnv,
	cwd?: string,
): Promise<InstalledPlugin | null> {
	const result = await run(claude, ['plugin', 'list', '--json'], env, 30_000, cwd);
	try {
		const plugins = JSON.parse(result.stdout) as Array<{id?: unknown; installPath?: unknown; enabled?: unknown}>;
		const entries = plugins.filter(
			(candidate) =>
				candidate.id === DISCORD_PLUGIN &&
				typeof candidate.installPath === 'string' &&
				path.isAbsolute(candidate.installPath),
		);
		const plugin = entries.find((candidate) => candidate.enabled !== false) ?? entries[0];
		if (plugin === undefined) return null;
		return {installPath: plugin.installPath as string, enabled: plugin.enabled !== false};
	} catch {
		return null;
	}
}

/** For the user to copy into Terminal, never run by the app. */
export function loginCommand(claudeConfig: string, homedir: string = os.homedir()): string {
	if (isDefaultClaudeConfig(claudeConfig, homedir)) return 'claude auth login';
	return `CLAUDE_CONFIG_DIR='${claudeConfig.replaceAll("'", "'\\''")}' claude auth login`;
}

export async function checkSprite(claudeConfig: string): Promise<SoloCrewCheck> {
	const toolchain = await resolveToolchain();
	const missing = TOOLS.filter((tool) => toolchain.tools[tool] === null);
	const claude = toolchain.tools.claude;
	const login = loginCommand(claudeConfig);
	if (claude === null) return {missing, loggedIn: null, pluginInstalled: null, loginCommand: login};
	const env = toolEnvironment(toolchain, claudeConfig);
	const [loggedIn, plugin] = await Promise.all([claudeLoggedIn(claude, env), installedDiscordPlugin(claude, env)]);
	return {missing, loggedIn, pluginInstalled: plugin !== null, loginCommand: login};
}

function lastLines(text: string): string {
	const lines = text.replace(/\s+$/, '').split('\n');
	return lines.slice(-LAST_LINES).join('\n');
}

async function tmux(toolchain: Toolchain, target: TmuxTarget, ...args: Array<string>): Promise<RunResult> {
	const binary = toolchain.tools.tmux;
	if (binary === null) return {code: null, stdout: '', stderr: 'tmux is missing'};
	return run(binary, tmuxArgs(target, ...args), {...process.env, PATH: toolchain.path}, 10_000);
}

export type SpriteWindow =
	| {readonly kind: 'none'}
	| {readonly kind: 'foreign'}
	| {readonly kind: 'ours'; readonly id: string; readonly paneDead: boolean; readonly panePid: number};

/** Reads `list-panes -s` with PANE_FORMAT: the app's window wins, then any other one with the Sprite's name. */
export function findSpriteWindow(listing: string): SpriteWindow {
	let foreign = false;
	for (const line of listing.split('\n')) {
		const [id, name, owner, dead, pid] = line.split('\t');
		if (owner === '1' && id && /^\d+$/.test(pid ?? '')) {
			return {kind: 'ours', id, paneDead: dead === '1', panePid: Number(pid)};
		}
		if (name === SPRITE_WINDOW) foreign = true;
	}
	return foreign ? {kind: 'foreign'} : {kind: 'none'};
}

const PANE_FORMAT = `#{window_id}\t#{window_name}\t#{${OWNER_OPTION}}\t#{pane_dead}\t#{pane_pid}`;

async function spriteWindow(toolchain: Toolchain, target: TmuxTarget): Promise<SpriteWindow> {
	const panes = await tmux(toolchain, target, 'list-panes', '-s', '-t', `=${target.session}`, '-F', PANE_FORMAT);
	return panes.code === 0 ? findSpriteWindow(panes.stdout) : {kind: 'none'};
}

interface ProcessEntry {
	readonly pid: number;
	readonly ppid: number;
	readonly args: string;
}

export function parseProcessTable(stdout: string): Array<ProcessEntry> {
	const entries: Array<ProcessEntry> = [];
	for (const line of stdout.split('\n')) {
		const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
		if (match) entries.push({pid: Number(match[1]), ppid: Number(match[2]), args: match[3]});
	}
	return entries;
}

// Claude Code starts the plugin as `bun run --cwd <plugin folder> ... start`, whose script runs
// `bun server.ts`; only the first carries the folder, .../claude-plugins-official/discord/<version>.
const DISCORD_PLUGIN_RUNNER = /\s--cwd\s.*\/claude-plugins-official\/discord\/[^/\s]+\s.*\bstart$/;
const PLUGIN_SERVER = /(^|[\s/])server\.ts(\s|$)/;

function descendants(root: number, children: ReadonlyMap<number, ReadonlyArray<ProcessEntry>>): Array<ProcessEntry> {
	const found: Array<ProcessEntry> = [];
	const pending = [...(children.get(root) ?? [])];
	while (pending.length > 0) {
		const entry = pending.pop() as ProcessEntry;
		found.push(entry);
		pending.push(...(children.get(entry.pid) ?? []));
	}
	return found;
}

function claudeProcess(panePid: number, processes: ReadonlyArray<ProcessEntry>): ProcessEntry | undefined {
	return processes.find((entry) => entry.ppid === panePid && /(^|\/)claude(\s|$)/.test(entry.args));
}

/** Whether the window's claude was started without asking; null when no claude runs there. */
export function runsWithoutAsking(panePid: number, processes: ReadonlyArray<ProcessEntry>): boolean | null {
	const claude = claudeProcess(panePid, processes);
	return claude === undefined ? null : /\s--dangerously-skip-permissions(\s|$)/.test(claude.args);
}

/**
 * Running: claude is the window shell's child and the Discord plugin's server runs under it.
 * Waiting: the shell is still starting claude, or claude runs without the plugin, at a prompt
 * such as trusting the folder or logging in.
 * Failed: claude has exited and the plain login shell took over, or the shell has exited too.
 */
export function classifySprite(
	paneDead: boolean,
	panePid: number,
	processes: ReadonlyArray<ProcessEntry>,
): SoloCrewSpriteState {
	if (paneDead) return 'failed';
	const claude = claudeProcess(panePid, processes);
	if (claude === undefined) {
		const shell = processes.find((entry) => entry.pid === panePid);
		return shell?.args.includes(`--channels plugin:${DISCORD_PLUGIN}`) ? 'waiting' : 'failed';
	}
	const children = new Map<number, Array<ProcessEntry>>();
	for (const entry of processes) children.set(entry.ppid, [...(children.get(entry.ppid) ?? []), entry]);
	const runners = descendants(claude.pid, children).filter((entry) => DISCORD_PLUGIN_RUNNER.test(entry.args));
	const serving = runners.some((runner) =>
		[runner, ...descendants(runner.pid, children)].some((entry) => PLUGIN_SERVER.test(entry.args)),
	);
	return serving ? 'running' : 'waiting';
}

function status(
	target: TmuxTarget,
	state: SoloCrewSpriteState,
	problem: SoloCrewProblem | null = null,
	lines: string | null = null,
	runningWithoutAsking: boolean | null = null,
): SoloCrewStatus {
	return {state, lastLines: lines, attachCommand: attachCommand(target), problem, reason: null, runningWithoutAsking};
}

async function readStatus(toolchain: Toolchain, target: TmuxTarget, window?: SpriteWindow): Promise<SoloCrewStatus> {
	const found = window ?? (await spriteWindow(toolchain, target));
	if (found.kind === 'foreign') return status(target, 'stopped', 'window-taken');
	if (found.kind === 'none') return status(target, 'stopped');
	const ps = await run('/bin/ps', ['-A', '-o', 'pid=,ppid=,args='], process.env, 10_000);
	const processes = parseProcessTable(ps.stdout);
	const state = classifySprite(found.paneDead, found.panePid, processes);
	const withoutAsking = found.paneDead ? null : runsWithoutAsking(found.panePid, processes);
	const attach = {attachCommand: attachCommand(target, found.id)};
	if (state === 'running') return {...status(target, state, null, null, withoutAsking), ...attach};
	const capture = await tmux(toolchain, target, 'capture-pane', '-p', '-J', '-t', found.id, '-S', '-60');
	return {...status(target, state, null, lastLines(capture.stdout), withoutAsking), ...attach};
}

export async function spriteStatus(target: TmuxTarget): Promise<SoloCrewStatus> {
	return readStatus(await recentToolchain(), target);
}

/** Closes the app's own window only; a foreign one with the same name stays. */
export async function stopSprite(target: TmuxTarget): Promise<SoloCrewStatus> {
	const toolchain = await resolveToolchain();
	const window = await spriteWindow(toolchain, target);
	if (window.kind === 'ours') await tmux(toolchain, target, 'kill-window', '-t', window.id);
	return readStatus(toolchain, target);
}

async function ensurePatchedPlugin(
	claude: string,
	env: NodeJS.ProcessEnv,
	workspace: string,
): Promise<SoloCrewProblem | null> {
	// Turned on for the SoloCrew folder only (local scope), so the config's other sessions don't start it.
	let plugin = await installedDiscordPlugin(claude, env, workspace);
	if (plugin === null || !plugin.enabled) {
		const action = plugin === null ? 'install' : 'enable';
		const result = await run(claude, ['plugin', action, DISCORD_PLUGIN, '--scope', 'local'], env, 180_000, workspace);
		if (result.code !== 0) logger.warn('Turning on the Discord plugin failed', {action, code: result.code});
		plugin = await installedDiscordPlugin(claude, env, workspace);
		if (plugin === null || !plugin.enabled) return 'plugin-install-failed';
	}
	// Claude Code runs the copy it installed under plugins/cache/, so that is the one to patch.
	const file = path.join(plugin.installPath, 'server.ts');
	const source = await fs.readFile(file, 'utf8');
	const patch = patchDiscordPluginSource(source);
	if (patch.status === 'incompatible') return 'plugin-incompatible';
	if (patch.permissionText === 'unsupported') {
		logger.warn('This Discord plugin version keeps permission requests in buttons the server drops');
	}
	if (patch.status === 'patched') {
		const mode = (await fs.stat(file)).mode & 0o777;
		await writeFileAtomically(file, patch.source, mode);
		logger.info('Patched the Discord plugin for SoloCrew', {permissionText: patch.permissionText});
	}
	return null;
}

export interface SpriteStart {
	readonly claudeConfig: string;
	readonly workspace: string;
	readonly stateDir: string;
	readonly token: string;
	readonly apiUrl: string;
	readonly ownerId: string;
	readonly channelId: string;
	readonly skipPermissions: boolean;
}

export async function startSprite(target: TmuxTarget, start: SpriteStart): Promise<SoloCrewStatus> {
	const toolchain = await resolveToolchain();
	const claude = toolchain.tools.claude;
	if (claude === null || TOOLS.some((tool) => toolchain.tools[tool] === null)) {
		return status(target, 'failed', 'missing-tools');
	}
	const window = await spriteWindow(toolchain, target);
	if (window.kind === 'foreign') return status(target, 'failed', 'window-taken');
	const current = await readStatus(toolchain, target, window);
	if (current.state === 'running' || current.state === 'waiting') return current;
	const env = toolEnvironment(toolchain, start.claudeConfig);
	if (!(await claudeLoggedIn(claude, env))) return status(target, 'failed', 'not-logged-in');
	await fs.mkdir(start.workspace, {recursive: true});
	const problem = await ensurePatchedPlugin(claude, env, start.workspace);
	if (problem !== null) return status(target, 'failed', problem);
	await writeSpriteEnv(start.stateDir, start.token, start.apiUrl);
	await writeSpriteAccess(start.stateDir, start.ownerId, start.channelId);
	if (window.kind === 'ours') await tmux(toolchain, target, 'kill-window', '-t', window.id);
	const session = await tmux(toolchain, target, 'has-session', '-t', `=${target.session}`);
	const launch: SpriteLaunch = {
		shell: toolchain.shell,
		claudeConfig: start.claudeConfig,
		stateDir: start.stateDir,
		workspace: start.workspace,
		skipPermissions: start.skipPermissions,
	};
	const opened = await tmux(toolchain, target, ...spriteWindowArgs(target, launch, session.code === 0));
	const id = opened.stdout.trim();
	if (opened.code !== 0 || !/^@\d+$/.test(id)) {
		logger.warn('Opening the Sprite window failed', {code: opened.code});
		return status(target, 'failed', 'tmux-failed', lastLines(opened.stderr));
	}
	await tmux(toolchain, target, 'set-option', '-w', '-t', id, OWNER_OPTION, '1');
	// If even the login shell exits, keep the pane so its last lines can still be read.
	await tmux(toolchain, target, 'set-option', '-w', '-t', id, 'remain-on-exit', 'on');
	return readStatus(toolchain, target);
}
