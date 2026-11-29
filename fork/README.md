# Fork notes (hanamizuki/fluxer)

This fork holds everything we run: the self-hosted Fluxer server and the
mobile app, built for our own iPhone. The server is this repository, a fork of
[fluxerapp/fluxer](https://github.com/fluxerapp/fluxer). The app lives in
`flutter_client/`, a `git subtree` of
[fluxerapp/flutter_client](https://github.com/fluxerapp/flutter_client), which
upstream keeps in its own repository.

## Branches

| Branch | What it is |
|---|---|
| `main` | Upstream `main` as it was when we forked. We don't commit to it or keep it current; releases are merged straight into `hana`. |
| `hana` | The upstream release we run, upstream's app under `flutter_client/`, and our changes. The server and the app are built from here. |
| feature branches | One per change, opened as a pull request into `hana`. |

For the server we follow upstream **release tags** (`fluxer-release@<version>`),
not `main`. For the app we follow upstream's **`canary`** branch. Our own
changes are kept small and in their own commits (all titled `fork: …`), so
upstream merges stay clean. Today they are:

- `.github/workflows/fork-server-dist.yaml`: builds the server release tarball on GitHub.
- `fork/`: these notes, `deploy-server.sh` and `ios-ota.sh`.
- `.gitmodules`, `.dockerignore`: the app's submodules, and keeping the app out of the server image.
- In `flutter_client/`:
  - iOS identity (`fork: sign the iOS app with our own Apple team`): bundle IDs
    `tw.hanamizuki.fluxer…`, team `Q9DF4CGJX3`, app group
    `group.tw.hanamizuki.fluxer`, and no entitlements our team can't use (push,
    associated domains, declared age range, App Attest, communication
    notifications).
  - `fork: Discord-style sidebar on large touch screens`.
  - `fork: light up a held message before its menu opens`.
  - `fork: Discord-width bottom sheets on large touch screens`.
  - `fork: keep the screen still behind narrowed sheets`.

Host names, addresses and paths of our machines never go into this public
repository. The scripts read them from a private env file (`FLUXER_FORK_ENV`,
default `~/Agents/references/fluxer-fork.env`).

# Server

## Take a new upstream release

```sh
git fetch upstream --tags
git push origin "fluxer-release@<version>"          # the tag has to exist in the fork
git switch -c sync/<version> origin/hana
git merge "fluxer-release@<version>"                # resolve conflicts, if any
git push -u origin sync/<version>                   # then open a PR into hana
```

## Build

Push a tag named after the upstream release the commit is based on. The
version must be that release's, because Fluxer orders releases and upgrades
its database by this version.

```sh
git tag "hana-server@<version>" <commit on hana>
git push origin "hana-server@<version>"
```

The `fork server dist` workflow builds `fluxer-<version>-linux-amd64.tar.zst`
inside `packaging/monolith/Dockerfile` (target `export`, as in
[Building from source](https://docs.fluxer.com/operator/build-from-source/))
and publishes it with its `SHA256SUMS` and the `Dockerfile` as the GitHub
release `hana-server@<version>`. A build without cache takes one to two hours.

Upstream's workflows run in the fork too (on pull requests, for example), and
they need upstream's secrets and runners, so they are disabled here with
`gh workflow disable <name> --repo hanamizuki/fluxer`. Only `fork server dist`
stays on; disable any other upstream workflow that shows up in Actions.

## Deploy

```sh
fork/deploy-server.sh <version>
```

On the server it downloads the release and checks the checksum, builds the
image `local/fluxer:fork-<version>` from the tarball, takes a backup with
`fluxerd backup` and copies it out of the data volume into `backups/`, points
`compose.yaml` at the new image (the old file is kept as
`compose.yaml.bak-<time>`), starts it and waits until it is healthy.

When Fluxer starts a newer release on older data, it also backs up and then
upgrades its database by itself
([Upgrades and rollbacks](https://docs.fluxer.com/operator/upgrades/)).

## Roll back

In the server's compose folder:

```sh
cp compose.yaml.bak-<time> compose.yaml
docker compose up -d
docker compose logs fluxer      # an older release on upgraded data waits and names the backup to restore
docker compose exec fluxer /opt/fluxer/current/bin/fluxerd restore /var/lib/fluxer/backups/<archive>
```

If the volume lost its backups, copy ours back first:
`docker compose cp backups/<archive> fluxer:/var/lib/fluxer/backups/`.
Anything posted after the upgrade is gone after a restore. Never use
`docker rm -f` on the fluxer container: it stops PostgreSQL uncleanly.

# Mobile app

## Take upstream app changes

```sh
git remote add upstream-app https://github.com/fluxerapp/flutter_client.git   # once
git fetch upstream-app canary
git switch -c sync/app-$(date +%Y%m%d) origin/hana
git subtree pull --prefix=flutter_client upstream-app canary --squash   # resolve conflicts, if any
git push -u origin HEAD                                                 # then open a PR into hana
```

The subtree started from upstream's own commit and our app changes sit on top
as ordinary commits, so a pull merges upstream's new work with ours instead of
replacing it. When an iOS file of the identity commit conflicts, keep
upstream's side and make the same edits again (`git show` on that commit lists
them); upstream changes `project.pbxproj` often. Build and try the result
(below) before merging the pull request.

## Build and publish

```sh
fork/ios-ota.sh                 # build, package and publish to the install page
fork/ios-ota.sh --no-publish    # build and package only: flutter_client/build/ota/Fluxer.ipa
```

It fetches the app's submodules (`dart_sdk`, `fluxer`), writes the module
switch files (`dart tool/configure_build.dart --profile=ios-store`, as
upstream's iOS CI does), generates the Riverpod files (`dart run build_runner
build`), builds the `stable` flavor with a timestamp build number (so iOS
treats every build as an update), checks the signature, zips `Runner.app`
into `Fluxer.ipa`, writes `manifest.plist`, and swaps both into the install
page's folder. The previous IPA stays there as `Fluxer.prev.ipa`; to roll
back, move it back to `Fluxer.ipa` and install again.

It needs a Mac with Xcode signed in to team `Q9DF4CGJX3` (the development
profile must list the phone), flutter, cocoapods, rustup (the 1.98.1
toolchain with its iOS targets) and cmake. Run it in a desktop session, or a
tmux whose login keychain is unlocked: over a plain SSH session codesign fails
with `errSecInternalComponent`.

This build can't receive push notifications: upstream's push relay sends with
the Fluxer team's APNs key, which can't reach an app signed by another team.

# Sending changes upstream

- **Server:** branch from `upstream/main`, put only the change there, push the
  branch here and open the pull request against `fluxerapp/fluxer`.
- **App:** GitHub only takes pull requests from a fork of the same repository.
  Fork `fluxerapp/flutter_client` when needed (`gh repo fork
  fluxerapp/flutter_client --clone=false`), then move the change over with
  `git format-patch --relative=flutter_client <commit>` and `git am` on a branch
  from upstream `canary`.
