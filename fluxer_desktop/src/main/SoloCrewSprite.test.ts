// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	attachCommand,
	classifySprite,
	claudeEnvironment,
	loginCommand,
	parseProbedPath,
	parseProcessTable,
	spriteWindowArgs,
	tmuxTarget,
	WINDOW_SCRIPT,
} from '@electron/main/SoloCrewSprite';
import {describe, expect, it, vi} from 'vitest';

vi.mock('@electron/common/Logger', () => ({createChildLogger: () => ({info() {}, warn() {}})}));

const HOME = '/Users/someone';
const launch = {
	shell: '/bin/zsh',
	claudeConfig: '/Users/someone/Claude Configs/work',
	stateDir: '/Users/someone/.solocrew/data/sprite',
	workspace: '/Users/someone/SoloCrew',
};

describe('tmux target', () => {
	it('uses the default socket and the solocrew session unless told otherwise', () => {
		expect(tmuxTarget({})).toEqual({socket: null, session: 'solocrew'});
		expect(attachCommand(tmuxTarget({}))).toBe('tmux attach -t solocrew:sprite');
		const test = tmuxTarget({SOLOCREW_TMUX_SOCKET: 'test-socket', SOLOCREW_TMUX_SESSION: 'solocrew-test'});
		expect(attachCommand(test)).toBe('tmux -L test-socket attach -t solocrew-test:sprite');
	});

	it('ignores names tmux would read as something else', () => {
		expect(tmuxTarget({SOLOCREW_TMUX_SOCKET: '../x', SOLOCREW_TMUX_SESSION: 'a:b'})).toEqual({
			socket: null,
			session: 'solocrew',
		});
	});
});

describe('spriteWindowArgs', () => {
	it('opens a login shell in the workspace that runs claude with the channel plugin', () => {
		expect(spriteWindowArgs({socket: null, session: 'solocrew'}, launch, false)).toEqual([
			'new-session',
			'-d',
			'-s',
			'solocrew',
			'-n',
			'sprite',
			'-c',
			'/Users/someone/SoloCrew',
			'-e',
			'CLAUDE_CONFIG_DIR=/Users/someone/Claude Configs/work',
			'-e',
			'DISCORD_STATE_DIR=/Users/someone/.solocrew/data/sprite',
			'--',
			'/bin/zsh',
			'-l',
			'-i',
			'-c',
			'command claude --channels plugin:discord@claude-plugins-official; exec "$SHELL" -l',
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

	it('keeps every value out of the shell script and adds no permission flags', () => {
		expect(WINDOW_SCRIPT).not.toContain(launch.claudeConfig);
		expect(WINDOW_SCRIPT).not.toMatch(/permission|dangerously/);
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

describe('parseProbedPath', () => {
	it('finds the PATH among whatever the interactive shell printed', () => {
		const stdout = 'Welcome back!\n\n__solocrew_path__/opt/homebrew/bin:/usr/bin:/bin\n';
		expect(parseProbedPath(stdout)).toBe('/opt/homebrew/bin:/usr/bin:/bin');
		expect(parseProbedPath('no marker here')).toBeNull();
	});
});

describe('classifySprite', () => {
	const table = (rows: string) => parseProcessTable(rows);

	it('is running once the plugin runs under claude', () => {
		const processes = table(
			[
				'  100     1 -zsh',
				'  200   100 claude --channels plugin:discord@claude-plugins-official',
				'  300   200 bun run --cwd /p --shell=bun --silent start',
				'  400   300 bun server.ts',
			].join('\n'),
		);
		expect(classifySprite(false, 100, processes)).toBe('running');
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
		const processes = table('100 1 -zsh\n200 100 claude\n900 1 claude\n901 900 bun server.ts');
		expect(classifySprite(false, 100, processes)).toBe('waiting');
	});
});
