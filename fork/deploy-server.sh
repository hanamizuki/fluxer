#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
#
# Installs a fork-built Fluxer release on our self-hosted compose install.
#
#   fork/deploy-server.sh <version>[-<n>]   e.g. fork/deploy-server.sh 2026.1128.359-1
#
# It needs the GitHub release hana-server@<version>[-<n>], which the workflow
# .github/workflows/fork-server-dist.yaml makes when that tag is pushed. <version>
# is the upstream release the build is based on; -<n> marks a later build of the
# fork on that same release (see fork/README.md).
# On the server it: downloads the release and checks its checksum, builds the
# image local/fluxer:fork-<version>[-<n>] from the tarball, takes a backup and copies
# it out of the data volume, points compose.yaml at the new image, starts it and
# waits until it's healthy. Rollback steps are in fork/README.md.
#
# This repository is public, so which machine and folder to use come from a
# private env file, FLUXER_FORK_ENV (default ~/Agents/references/fluxer-fork.env).
# It must define:
#   fluxer_remote "<command>"   runs <command> on the server, stdin passed through
#   FLUXER_SERVER_DIR           folder holding compose.yaml, relative to the server user's home
set -euo pipefail

if [[ "${1:-}" == --remote ]]; then
  # --- This part runs on the server (sent over stdin by the part below). ---
  release="$2" dir="$3" repo="$4"
  version="${release%%-*}" # the upstream release; the build and its tarball carry this one
  cd ~ && cd "$dir"
  tag="hana-server@${release}"
  image="local/fluxer:fork-${release}"
  work="build/fork-${release}"
  fluxerd=/opt/fluxer/current/bin/fluxerd # full path: older images don't put it on PATH

  if docker image inspect "$image" >/dev/null 2>&1; then
    echo "==> $image already built"
  else
    echo "==> downloading $tag"
    mkdir -p "$work/dist" "$work/ctx"
    base="https://github.com/${repo}/releases/download/${tag/@/%40}"
    tarball="fluxer-${version}-linux-amd64.tar.zst"
    curl -fsSL --retry 3 -o "$work/dist/$tarball" "$base/$tarball"
    curl -fsSL --retry 3 -o "$work/SHA256SUMS" "$base/SHA256SUMS"
    curl -fsSL --retry 3 -o "$work/Dockerfile" "$base/Dockerfile"
    (cd "$work/dist" && grep -E "  ${tarball}\$" ../SHA256SUMS | sha256sum -c -)
    echo "==> building $image"
    docker build -f "$work/Dockerfile" --build-arg SOURCE=fromdist --build-arg BUILD_VERSION="$version" \
      --build-context dist="$work/dist" --target runtime -t "$image" "$work/ctx"
  fi

  stamp="$(date +%Y%m%d-%H%M%S)"
  echo "==> backing up the running instance"
  # </dev/null: this script arrives on stdin, and docker compose exec would read the rest of it.
  docker compose exec -T fluxer "$fluxerd" backup </dev/null
  archive="$(docker compose exec -T fluxer sh -c 'ls -1t /var/lib/fluxer/backups | head -n 1' </dev/null)"
  mkdir -p backups
  # A copy outside the volume, in case the volume itself is lost.
  docker compose cp "fluxer:/var/lib/fluxer/backups/${archive}" "backups/${archive}"
  test -s "backups/${archive}"
  echo "    backups/${archive}"

  cp compose.yaml "compose.yaml.bak-${stamp}"
  sed -i -E "s#^([[:space:]]*image:[[:space:]]*)local/fluxer:[^[:space:]]+#\1${image}#" compose.yaml
  grep -q "image: ${image}" compose.yaml
  echo "==> starting $image (compose.yaml.bak-${stamp} has the previous file)"
  docker compose up -d

  # The image's healthcheck allows 300s to start; an upgrade also migrates the database first.
  container="$(docker compose ps -q fluxer)"
  for _ in $(seq 1 60); do
    status="$(docker inspect -f '{{.State.Health.Status}}' "$container")"
    [[ "$status" == healthy ]] && break
    sleep 10
  done
  if [[ "$status" != healthy ]]; then
    echo "!! fluxer is '$status' after 10 minutes; see 'docker compose logs fluxer' and the rollback steps in fork/README.md" >&2
    exit 1
  fi
  # A sidecar sharing fluxer's network (network_mode: service:fluxer) has to follow the new container.
  # Not a pipe: grep -q stops reading at the match, and under pipefail the writer's broken pipe would fail the test.
  if grep -qx edge-relay < <(docker compose config --services); then
    docker compose up -d --no-deps --force-recreate edge-relay
  fi
  docker compose ps
  echo "==> fluxer ${release} (fork build) is healthy"
  exit 0
fi

# --- This part runs where you start the deploy. ---
release="${1:?usage: fork/deploy-server.sh <version>[-<n>], e.g. 2026.1128.359 or 2026.1128.359-1}"
if [[ ! "$release" =~ ^[0-9]{4}\.[0-9]{4}\.[0-9]+(-[1-9][0-9]*)?$ ]]; then
  echo "not a release version: $release" >&2
  exit 64
fi
env_file="${FLUXER_FORK_ENV:-$HOME/Agents/references/fluxer-fork.env}"
# shellcheck source=/dev/null
source "$env_file"
: "${FLUXER_SERVER_DIR:?set it in $env_file}"
repo="${FLUXER_FORK_REPO:-hanamizuki/solocrew-fluxer}"
gh release view "hana-server@${release}" --repo "$repo" >/dev/null # fail early when the build isn't published yet
fluxer_remote "bash -s -- --remote $(printf '%q %q %q' "$release" "$FLUXER_SERVER_DIR" "$repo")" <"$0"
