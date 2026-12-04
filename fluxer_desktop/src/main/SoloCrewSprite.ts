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
// Valid in sh, bash, zsh and fish. `command` skips an alias or function named claude, so the
// user's own flags don't sneak in; when claude exits the login shell takes over and the window stays.
const PROBE_SCRIPT = `printf '\\n${PROBE_MARK}%s\\n' "$PATH"`;
export const WINDOW_SCRIPT = `command claude --channels plugin:${DISCORD_PLUGIN}; exec "$SHELL" -l`;
const LAST_LINES = 12;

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

export function attachCommand(target: TmuxTarget): string {
	const socket = target.socket === null ? '' : ` -L ${target.socket}`;
	return `tmux${socket} attach -t ${target.session}:${SPRITE_WINDOW}`;
}

function tmuxArgs(target: TmuxTarget, ...args: Array<string>): Array<string> {
	return target.socket === null ? args : ['-L', target.socket, ...args];
}

function windowTarget(target: TmuxTarget): string {
	return `=${target.session}:=${SPRITE_WINDOW}`;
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
}

/** tmux arguments that open the Sprite's window, in a new session or beside the session's other windows. */
export function spriteWindowArgs(target: TmuxTarget, launch: SpriteLaunch, sessionExists: boolean): Array<string> {
	const environment = {...claudeEnvironment(launch.claudeConfig), DISCORD_STATE_DIR: launch.stateDir};
	const placement = sessionExists
		? ['new-window', '-d', '-t', `=${target.session}:`, '-n', SPRITE_WINDOW]
		: ['new-session', '-d', '-s', target.session, '-n', SPRITE_WINDOW];
	return [
		...placement,
		'-c',
		launch.workspace,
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

function run(file: string, args: ReadonlyArray<string>, env: NodeJS.ProcessEnv, timeoutMs: number): Promise<RunResult> {
	return new Promise((resolve) => {
		const child = execFile(
			file,
			args,
			{env, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024},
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

async function installedDiscordPlugin(claude: string, env: NodeJS.ProcessEnv): Promise<InstalledPlugin | null> {
	const result = await run(claude, ['plugin', 'list', '--json'], env, 30_000);
	try {
		const plugins = JSON.parse(result.stdout) as Array<{id?: unknown; installPath?: unknown; enabled?: unknown}>;
		const plugin = plugins.find((candidate) => candidate.id === DISCORD_PLUGIN);
		if (plugin === undefined || typeof plugin.installPath !== 'string' || !path.isAbsolute(plugin.installPath)) {
			return null;
		}
		return {installPath: plugin.installPath, enabled: plugin.enabled !== false};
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

/**
 * Running: claude is the window shell's child and the plugin's server.ts runs under it.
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
	const claude = processes.find((entry) => entry.ppid === panePid && /(^|\/)claude(\s|$)/.test(entry.args));
	if (claude === undefined) {
		const shell = processes.find((entry) => entry.pid === panePid);
		return shell?.args.includes(`--channels plugin:${DISCORD_PLUGIN}`) ? 'waiting' : 'failed';
	}
	const children = new Map<number, Array<ProcessEntry>>();
	for (const entry of processes) children.set(entry.ppid, [...(children.get(entry.ppid) ?? []), entry]);
	const pending = [...(children.get(claude.pid) ?? [])];
	while (pending.length > 0) {
		const entry = pending.pop() as ProcessEntry;
		if (/\bserver\.ts\b/.test(entry.args)) return 'running';
		pending.push(...(children.get(entry.pid) ?? []));
	}
	return 'waiting';
}

function status(
	target: TmuxTarget,
	state: SoloCrewSpriteState,
	problem: SoloCrewProblem | null = null,
	lines: string | null = null,
): SoloCrewStatus {
	return {state, lastLines: lines, attachCommand: attachCommand(target), problem};
}

async function readStatus(toolchain: Toolchain, target: TmuxTarget): Promise<SoloCrewStatus> {
	const pane = await tmux(
		toolchain,
		target,
		'list-panes',
		'-t',
		windowTarget(target),
		'-F',
		'#{pane_dead} #{pane_pid}',
	);
	const match = /^(\d) (\d+)/.exec(pane.stdout);
	if (pane.code !== 0 || match === null) return status(target, 'stopped');
	const processes = await run('/bin/ps', ['-A', '-o', 'pid=,ppid=,args='], process.env, 10_000);
	const state = classifySprite(match[1] === '1', Number(match[2]), parseProcessTable(processes.stdout));
	if (state === 'running') return status(target, state);
	const capture = await tmux(toolchain, target, 'capture-pane', '-p', '-J', '-t', windowTarget(target), '-S', '-60');
	return status(target, state, null, lastLines(capture.stdout));
}

export async function spriteStatus(target: TmuxTarget): Promise<SoloCrewStatus> {
	return readStatus(await recentToolchain(), target);
}

export async function stopSprite(target: TmuxTarget): Promise<SoloCrewStatus> {
	const toolchain = await resolveToolchain();
	await tmux(toolchain, target, 'kill-window', '-t', windowTarget(target));
	return readStatus(toolchain, target);
}

async function ensurePatchedPlugin(claude: string, env: NodeJS.ProcessEnv): Promise<SoloCrewProblem | null> {
	let plugin = await installedDiscordPlugin(claude, env);
	if (plugin === null) {
		const install = await run(claude, ['plugin', 'install', DISCORD_PLUGIN], env, 180_000);
		if (install.code !== 0) logger.warn('Installing the Discord plugin failed', {code: install.code});
		plugin = await installedDiscordPlugin(claude, env);
		if (plugin === null) return 'plugin-install-failed';
	}
	if (!plugin.enabled) {
		await run(claude, ['plugin', 'enable', DISCORD_PLUGIN], env, 30_000);
	}
	// Claude Code runs the copy it installed under plugins/cache/, so that is the one to patch.
	const file = path.join(plugin.installPath, 'server.ts');
	const source = await fs.readFile(file, 'utf8');
	const patch = patchDiscordPluginSource(source);
	if (patch.status === 'incompatible') return 'plugin-incompatible';
	if (patch.status === 'patched') {
		const mode = (await fs.stat(file)).mode & 0o777;
		await writeFileAtomically(file, patch.source, mode);
		logger.info('Patched the Discord plugin to read DISCORD_API_URL');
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
}

export async function startSprite(target: TmuxTarget, start: SpriteStart): Promise<SoloCrewStatus> {
	const toolchain = await resolveToolchain();
	const claude = toolchain.tools.claude;
	if (claude === null || TOOLS.some((tool) => toolchain.tools[tool] === null)) {
		return status(target, 'failed', 'missing-tools');
	}
	const current = await readStatus(toolchain, target);
	if (current.state === 'running' || current.state === 'waiting') return current;
	const env = toolEnvironment(toolchain, start.claudeConfig);
	if (!(await claudeLoggedIn(claude, env))) return status(target, 'failed', 'not-logged-in');
	const problem = await ensurePatchedPlugin(claude, env);
	if (problem !== null) return status(target, 'failed', problem);
	await writeSpriteEnv(start.stateDir, start.token, start.apiUrl);
	await writeSpriteAccess(start.stateDir, start.ownerId, start.channelId);
	await fs.mkdir(start.workspace, {recursive: true});
	if (current.state === 'failed') {
		await tmux(toolchain, target, 'kill-window', '-t', windowTarget(target));
	}
	const session = await tmux(toolchain, target, 'has-session', '-t', `=${target.session}`);
	const launch: SpriteLaunch = {
		shell: toolchain.shell,
		claudeConfig: start.claudeConfig,
		stateDir: start.stateDir,
		workspace: start.workspace,
	};
	const opened = await tmux(toolchain, target, ...spriteWindowArgs(target, launch, session.code === 0));
	if (opened.code !== 0) {
		logger.warn('Opening the Sprite window failed', {code: opened.code});
		return status(target, 'failed', 'tmux-failed', lastLines(opened.stderr));
	}
	// If even the login shell exits, keep the pane so its last lines can still be read.
	await tmux(toolchain, target, 'set-option', '-w', '-t', windowTarget(target), 'remain-on-exit', 'on');
	return readStatus(toolchain, target);
}
