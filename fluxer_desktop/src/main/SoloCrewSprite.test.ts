// SPDX-License-Identifier: AGPL-3.0-or-later

import {execFileSync} from 'node:child_process';
import {chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
	attachCommand,
	classifySprite,
	claudeEnvironment,
	findSpriteWindow,
	loginCommand,
	parseProbedPath,
	parseProcessTable,
	runsWithoutAsking,
	spriteWindowArgs,
	tmuxTarget,
	WINDOW_SCRIPT,
} from '@electron/main/SoloCrewSprite';
import {afterAll, describe, expect, it, vi} from 'vitest';

vi.mock('@electron/common/Logger', () => ({createChildLogger: () => ({info() {}, warn() {}})}));

const HOME = '/Users/someone';
const launch = {
	shell: '/bin/zsh',
	claudeConfig: '/Users/someone/Claude Configs/work',
	stateDir: '/Users/someone/.solocrew/data/sprite',
	workspace: '/Users/someone/SoloCrew',
	skipPermissions: false,
};

describe('tmux target', () => {
	it('uses the default socket and the solocrew session unless told otherwise', () => {
		expect(tmuxTarget({})).toEqual({socket: null, session: 'solocrew'});
		expect(attachCommand(tmuxTarget({}))).toBe('tmux attach -t solocrew:sprite');
		const test = tmuxTarget({SOLOCREW_TMUX_SOCKET: 'test-socket', SOLOCREW_TMUX_SESSION: 'solocrew-test'});
		expect(attachCommand(test)).toBe('tmux -L test-socket attach -t solocrew-test:sprite');
	});

	it('attaches to the marked window by its ID, which still works after a rename', () => {
		expect(attachCommand(tmuxTarget({}), '@12')).toBe('tmux attach -t solocrew:@12');
	});

	it('ignores names tmux would read as something else', () => {
		expect(tmuxTarget({SOLOCREW_TMUX_SOCKET: '../x', SOLOCREW_TMUX_SESSION: 'a:b'})).toEqual({
			socket: null,
			session: 'solocrew',
		});
	});
});

describe('spriteWindowArgs', () => {
	it('opens a login shell in the workspace and hands it the values in its own variables', () => {
		expect(spriteWindowArgs({socket: null, session: 'solocrew'}, launch, false)).toEqual([
			'new-session',
			'-d',
			'-s',
			'solocrew',
			'-n',
			'sprite',
			'-P',
			'-F',
			'#{window_id}',
			'-c',
			'/Users/someone/SoloCrew',
			'-e',
			'SOLOCREW_CLAUDE_CONFIG_DIR=/Users/someone/Claude Configs/work',
			'-e',
			'SOLOCREW_DISCORD_STATE_DIR=/Users/someone/.solocrew/data/sprite',
			'-e',
			'SOLOCREW_SKIP_PERMISSIONS=0',
			'--',
			'/bin/zsh',
			'-l',
			'-i',
			'-c',
			WINDOW_SCRIPT,
		]);
	});

	it('adds a window to an existing session', () => {
		expect(spriteWindowArgs({socket: 'x', session: 'solocrew'}, launch, true).slice(0, 6)).toEqual([
			'new-window',
			'-d',
			'-t',
			'=solocrew:',
			'-n',
			'sprite',
		]);
	});

	it('doubles # in the folder, which tmux would otherwise read as a format', () => {
		const args = spriteWindowArgs(
			{socket: null, session: 'solocrew'},
			{...launch, workspace: '/Users/a/#1 a#{S}b'},
			false,
		);
		expect(args[args.indexOf('-c') + 1]).toBe('/Users/a/##1 a##{S}b');
	});

	it('leaves the config empty for the default one and passes the permission choice', () => {
		const args = spriteWindowArgs(
			{socket: null, session: 'solocrew'},
			{...launch, claudeConfig: path.join(os.homedir(), '.claude'), skipPermissions: true},
			false,
		);
		expect(args).toContain('SOLOCREW_CLAUDE_CONFIG_DIR=');
		expect(args).toContain('SOLOCREW_SKIP_PERMISSIONS=1');
	});

	it('keeps every value out of the shell script', () => {
		expect(WINDOW_SCRIPT).not.toContain(launch.claudeConfig);
		expect(WINDOW_SCRIPT.slice(WINDOW_SCRIPT.indexOf("'") + 1, WINDOW_SCRIPT.lastIndexOf("'"))).not.toMatch(/['\\]/);
	});

	it('shows a login command that quotes the config folder', () => {
		expect(loginCommand(`${HOME}/.claude`, HOME)).toBe('claude auth login');
		expect(loginCommand(`${HOME}/it's mine`, HOME)).toBe(`CLAUDE_CONFIG_DIR='${HOME}/it'\\''s mine' claude auth login`);
	});

	it('leaves CLAUDE_CONFIG_DIR unset for the default config', () => {
		expect(claudeEnvironment(`${HOME}/.claude`, HOME)).toEqual({});
		expect(claudeEnvironment(`${HOME}/.claude/`, HOME)).toEqual({});
		expect(claudeEnvironment(`${HOME}/work`, HOME)).toEqual({CLAUDE_CONFIG_DIR: `${HOME}/work`});
	});
});

describe('the window script, in every login shell', () => {
	const scratch = mkdtempSync(path.join(os.tmpdir(), 'solocrew-window-'));
	afterAll(() => rmSync(scratch, {recursive: true, force: true}));
	// Stands in for claude and writes down what it was started with.
	writeFileSync(
		path.join(scratch, 'claude'),
		[
			'#!/bin/sh',
			'{',
			'printf "args=%s\\n" "$*"',
			'for name in CLAUDE_CONFIG_DIR DISCORD_BOT_TOKEN DISCORD_ACCESS_MODE DISCORD_STATE_DIR; do',
			// biome-ignore lint/suspicious/noTemplateCurlyInString: a shell script, not a template
			'  eval "set=\\${$name+x}"; eval "value=\\${$name}"',
			'  if [ -n "$set" ]; then printf "%s=%s\\n" "$name" "$value"; else printf "%s unset\\n" "$name"; fi',
			'done',
			'} > "$SOLOCREW_TEST_OUT"',
			'',
		].join('\n'),
	);
	chmodSync(path.join(scratch, 'claude'), 0o755);
	const shells = ['/bin/sh', '/bin/bash', '/bin/zsh', '/opt/homebrew/bin/fish', '/usr/local/bin/fish', '/usr/bin/fish'];
	// A tmux server or a startup file left these behind; the Sprite must not run with them.
	const inherited = {
		CLAUDE_CONFIG_DIR: '/somewhere/else',
		DISCORD_BOT_TOKEN: 'inherited-token',
		DISCORD_ACCESS_MODE: 'static',
	};
	const awkward = '/Users/someone/it\'s "mine" $HOME `x` #1';

	function launchWith(shell: string, values: Record<string, string>): string {
		const out = path.join(scratch, `${path.basename(shell)}-${values.SOLOCREW_SKIP_PERMISSIONS}.txt`);
		execFileSync(shell, ['-c', WINDOW_SCRIPT], {
			env: {
				PATH: `${scratch}:/usr/bin:/bin`,
				HOME: scratch,
				SHELL: '/usr/bin/true',
				SOLOCREW_TEST_OUT: out,
				...inherited,
				...values,
			},
		});
		return readFileSync(out, 'utf8');
	}

	for (const shell of shells.filter((candidate) => existsSync(candidate))) {
		it(`${path.basename(shell)}: uses the chosen config, state folder and permission mode, never inherited ones`, () => {
			expect(
				launchWith(shell, {
					SOLOCREW_CLAUDE_CONFIG_DIR: awkward,
					SOLOCREW_DISCORD_STATE_DIR: `${awkward}/state`,
					SOLOCREW_SKIP_PERMISSIONS: '0',
				}),
			).toBe(
				[
					'args=--allowedTools mcp__plugin_discord_discord --channels plugin:discord@claude-plugins-official',
					`CLAUDE_CONFIG_DIR=${awkward}`,
					'DISCORD_BOT_TOKEN unset',
					'DISCORD_ACCESS_MODE unset',
					`DISCORD_STATE_DIR=${awkward}/state`,
					'',
				].join('\n'),
			);
			expect(
				launchWith(shell, {
					SOLOCREW_CLAUDE_CONFIG_DIR: '',
					SOLOCREW_DISCORD_STATE_DIR: '/state',
					SOLOCREW_SKIP_PERMISSIONS: '1',
				}),
			).toBe(
				[
					'args=--dangerously-skip-permissions --allowedTools mcp__plugin_discord_discord --channels plugin:discord@claude-plugins-official',
					'CLAUDE_CONFIG_DIR unset',
					'DISCORD_BOT_TOKEN unset',
					'DISCORD_ACCESS_MODE unset',
					'DISCORD_STATE_DIR=/state',
					'',
				].join('\n'),
			);
		});
	}
});

describe('findSpriteWindow', () => {
	it('knows the window it opened by its mark, even renamed', () => {
		expect(findSpriteWindow('@3\tsprite\t1\t0\t100\n')).toEqual({
			kind: 'ours',
			id: '@3',
			paneDead: false,
			panePid: 100,
		});
		expect(findSpriteWindow('@1\tzsh\t\t0\t90\n@4\tmine\t1\t1\t120\n')).toEqual({
			kind: 'ours',
			id: '@4',
			paneDead: true,
			panePid: 120,
		});
	});

	it('leaves a window with the same name it did not open alone', () => {
		expect(findSpriteWindow('@2\tsprite\t\t0\t80\n')).toEqual({kind: 'foreign'});
		expect(findSpriteWindow('@2\tsprite\t\t0\t80\n@5\tsprite\t1\t0\t81\n')).toMatchObject({kind: 'ours', id: '@5'});
		expect(findSpriteWindow('@1\tzsh\t\t0\t90\n')).toEqual({kind: 'none'});
		expect(findSpriteWindow('')).toEqual({kind: 'none'});
	});
});

describe('parseProbedPath', () => {
	it('finds the PATH among whatever the interactive shell printed', () => {
		const stdout = 'Welcome back!\n\n__solocrew_path__/opt/homebrew/bin:/usr/bin:/bin\n';
		expect(parseProbedPath(stdout)).toBe('/opt/homebrew/bin:/usr/bin:/bin');
		expect(parseProbedPath('no marker here')).toBeNull();
	});
});

describe('classifySprite', () => {
	const table = (rows: string) => parseProcessTable(rows);
	const RUNNER =
		'/opt/homebrew/bin/bun run --cwd /Users/someone/Claude Configs/work/plugins/cache/claude-plugins-official/discord/0.0.6 --shell=bun --silent start';

	it('is running once the Discord plugin serves under claude', () => {
		const processes = table(
			[
				'  100     1 -zsh',
				'  200   100 claude --channels plugin:discord@claude-plugins-official',
				`  300   200 ${RUNNER}`,
				'  400   300 bun server.ts',
			].join('\n'),
		);
		expect(classifySprite(false, 100, processes)).toBe('running');
	});

	it('does not count another MCP server named server.ts', () => {
		const other = table(
			[
				'100 1 -zsh',
				'200 100 claude --channels plugin:discord@claude-plugins-official',
				'300 200 node /Users/someone/tools/notes/server.ts',
				'310 200 bun run --cwd /Users/someone/plugins/cache/other-market/notes/1.0 start',
				'311 310 bun server.ts',
			].join('\n'),
		);
		expect(classifySprite(false, 100, other)).toBe('waiting');
	});

	it('is waiting while the plugin is still installing its packages', () => {
		const installing = table(`100 1 -zsh\n200 100 claude\n300 200 ${RUNNER}\n400 300 bun install --no-summary`);
		expect(classifySprite(false, 100, installing)).toBe('waiting');
	});

	it('is waiting while claude runs without the plugin, at a prompt', () => {
		expect(classifySprite(false, 100, table('100 1 -zsh\n200 100 claude --channels x'))).toBe('waiting');
	});

	it('is waiting while the login shell is still on its way to claude', () => {
		const starting = `100 1 /bin/zsh -l -i -c ${WINDOW_SCRIPT}`;
		expect(classifySprite(false, 100, table(starting))).toBe('waiting');
	});

	it('has failed when claude is gone or the pane is dead', () => {
		expect(classifySprite(false, 100, table('100 1 -zsh\n300 100 vim server.ts'))).toBe('failed');
		expect(classifySprite(true, 100, table('100 1 -zsh'))).toBe('failed');
	});

	it('does not count the plugin of a claude somewhere else', () => {
		const processes = table(`100 1 -zsh\n200 100 claude\n900 1 claude\n901 900 ${RUNNER}\n902 901 bun server.ts`);
		expect(classifySprite(false, 100, processes)).toBe('waiting');
	});
});

describe('runsWithoutAsking', () => {
	const table = (rows: string) => parseProcessTable(rows);

	it('reads the permission mode off the window’s own claude', () => {
		const asking = table(
			'100 1 -zsh\n200 100 claude --allowedTools mcp__plugin_discord_discord --channels plugin:discord@claude-plugins-official',
		);
		expect(runsWithoutAsking(100, asking)).toBe(false);
		const skipping = table(
			'100 1 -zsh\n200 100 claude --dangerously-skip-permissions --allowedTools mcp__plugin_discord_discord --channels x',
		);
		expect(runsWithoutAsking(100, skipping)).toBe(true);
	});

	it('knows nothing while no claude runs in the window', () => {
		expect(runsWithoutAsking(100, table(`100 1 /bin/zsh -l -i -c ${WINDOW_SCRIPT}`))).toBeNull();
		expect(runsWithoutAsking(100, table('100 1 -zsh\n900 1 claude --dangerously-skip-permissions'))).toBeNull();
	});
});
