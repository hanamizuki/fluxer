# SoloCrew on macOS

The stable macOS build uses the display and executable name SoloCrew, the bundle
ID `tw.hanamizuki.solocrew.desktop`, and the external URL scheme `solocrew://`.
The installer puts the signed bundle in `/Applications/SoloCrew.app` and
checks the identity of an existing app before replacing it.

In a normal launch the desktop profile lives in
`~/Library/Application Support/SoloCrew/`. A new profile starts at account
setup. Signing into an existing server account opens its existing conversations.
Subsequent SoloCrew installs reuse the profile. Portable launches keep the
profile beside the bundle under `data/SoloCrew/`.

The Help menu links to the build’s source revision. Signed builds and the
previous installable bundle are staged under the private staging directory’s
`solocrew/` subdirectory. See the [fork guide](../../fork/README.md) for commands.

## SoloCrew settings

On macOS the community rail has a settings button after the add-community button. It
opens SoloCrew settings, with a Folder tab and a Sprite tab. Windows, Linux and the web
app don't show the button, because only the macOS app has the local half.

### Files

`SOLOCREW_HOME`, by default `~/.solocrew`, holds:

- `config.json`: the SoloCrew folder, the Claude config folders the user added, and the
  Sprite: its name, Claude config folder, bot application and user IDs, community,
  channel, owner and the server's API address. It never holds the bot token.
- `data/sprite/`, the state folder of Claude's Discord channel plugin: `.env` with
  `DISCORD_BOT_TOKEN` and `DISCORD_API_URL`, and `access.json`, which lets only the owner
  through: by direct message on an allowlist, and in the Sprite's channel without having
  to mention it.

Folders are readable by the owner only (0700) and so are the files (0600).

### Folder

The Folder tab shows the SoloCrew folder, by default `~/SoloCrew`, and changes it with a
folder picker. The Sprite runs in this folder, which is created when it starts.

### Setting up the Sprite

The Sprite is Claude Code running in tmux on this Mac, connected to the server as a bot
through Claude's official Discord channel plugin.

- Claude configs: `~/.claude` when it exists, and folders the user adds with a folder
  picker. The disk isn't searched.
- The chosen config is checked: `tmux`, `bun` and `claude` must be on the PATH of the
  user's login shell (an app opened from Finder gets a minimal PATH), the config must be
  signed in, and the plugin is installed or not. Missing tools are listed with a command
  to copy and a way to check again; a config that isn't signed in shows the command that
  signs it in. Create stays disabled until both pass.
- Community: a new one, named by the user, or one the user owns.
- Create makes a bot application named after the Sprite, makes the community if it is new,
  adds the bot to it with permission to view, send, read history, react, attach files and
  embed links, makes a text channel `sprite`, and starts the Sprite. Each result is saved
  on this Mac before the next request, so trying again after a failure continues where it
  stopped: no second bot, community or channel. A bot that is already in the community
  counts as added, and until the channel exists the user may switch to another community
  they own.
- The bot token reaches the macOS app once and is written only to `.env`. It isn't logged
  and the window never gets it back.

### Running the Sprite

- tmux session `solocrew`, window `sprite`, on tmux's default socket.
  `SOLOCREW_TMUX_SOCKET` and `SOLOCREW_TMUX_SESSION` choose others, for tests.
- The window runs the user's login shell in the SoloCrew folder. It runs
  `claude --channels plugin:discord@claude-plugins-official` with `DISCORD_STATE_DIR` set to
  the state folder and `CLAUDE_CONFIG_DIR` set to the chosen config, except for
  `~/.claude`, where it stays unset because Claude Code keeps that config's sign-in under
  the unset name. An alias or shell function named `claude` is bypassed, and no permission
  flags are added: the config's own permission settings apply. When claude exits, the
  login shell takes over and the window stays.
- Before starting, the app checks the tools and the sign-in again, installs the plugin into
  the config when it's missing and enables it when it's disabled, patches the copy Claude
  Code runs (under the config's `plugins/cache/`), writes `.env` and `access.json`, and
  creates the SoloCrew folder.
- The patch teaches the plugin `DISCORD_API_URL` (`https://<host>/api/v<n>`, read only from
  the state folder's `.env`), and points its HTTP client and gateway there. The address
  uses `v10`: the server answers Discord's version 10 and sends what discord.js needs
  ([Discord client compatibility](discord-compat.md)), so nothing else in the plugin
  changes. A file that already has the patch's marker, `/*fluxer-endpoint*/`, is left
  alone. When the plugin has changed and any place the patch expects is missing, nothing is
  written and the Sprite fails to start with the plugin version reported as unsupported.
  The patch is applied on every start, so a plugin update gets it on the next start.
- Status:
  - Running: claude runs in the window and the plugin's server runs under it.
  - Waiting for you: the shell is still starting claude, or claude runs without the plugin,
    at a prompt such as trusting the folder or signing in.
  - Stopped: there is no window.
  - Failed to start: a check before starting failed, tmux couldn't open the window, or
    claude has exited.

  When the Sprite isn't running, the window's last lines are shown. The command that opens
  the window, `tmux attach -t solocrew:sprite` (with `-L` for another socket), is shown
  with a copy button, next to Start, Stop, Restart and a link to the Sprite's channel. Stop
  closes the window.

### Security

- Only the app's own top-level document may call the settings API. A message's embed, an
  iframe or a page opened from a link can't.
- The macOS app validates every value the window sends: IDs are digits, the API address is
  `https` and ends in `/api/v<n>`, the token has only token characters, folders are
  absolute paths without control characters, and the Claude config is one it offered.
- Commands are fixed programs with argument lists. Values never go into a shell string, and
  the login shell is asked only for its PATH.

### Not yet

The Sprite doesn't start at login and can't be removed from these settings. The app
doesn't create a Claude config or install tmux, bun or Claude Code. Installing the plugin
turns it on for every session of that config: those sessions start its server too, and
without a token in the plugin's default state folder it exits with an error there.
