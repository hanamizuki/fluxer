# Fork notes (hanamizuki/fluxer)

This fork runs our self-hosted Fluxer server. Upstream is
[fluxerapp/fluxer](https://github.com/fluxerapp/fluxer). The mobile app fork is
[hanamizuki/flutter_client](https://github.com/hanamizuki/flutter_client).

## Branches

| Branch | What it is |
|---|---|
| `main` | Upstream `main` as it was when we forked. We don't commit to it or keep it current; releases are merged straight into `hana`. |
| `hana` | The upstream release we run, plus our changes. The server is built from here. |
| feature branches | One per change, opened as a pull request into `hana`. |

We follow upstream **release tags** (`fluxer-release@<version>`), not `main`.
Our own changes are kept to new files where possible, so upstream merges stay
clean. To see all of them: `git diff fluxer-release@<version>...hana --stat`.
Today they are:

- `.github/workflows/fork-server-dist.yaml`: builds the release tarball on GitHub.
- `fork/`: these notes and `deploy-server.sh`.

Host names, addresses and paths of our machines never go into this public
repository. The scripts read them from a private env file (`FLUXER_FORK_ENV`,
default `~/Agents/references/fluxer-fork.env`).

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
