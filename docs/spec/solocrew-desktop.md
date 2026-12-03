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
