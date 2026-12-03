#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
#
# Sets the SoloCrew name, accent colour and images (fork/branding/) on our running instance.
#
#   fork/apply-branding.sh
#
# It uses the admin API the way `rexctl branding set` does: each request goes to the operator
# relay inside the fluxer container, which serves /admin routes as the instance's operator, so
# no token is needed. It sends the same values every time, so running it again changes nothing.
#
# This repository is public, so which machine and folder to use come from a private env file,
# FLUXER_FORK_ENV (default ~/Agents/references/fluxer-fork.env), as for deploy-server.sh.
# It must define:
#   fluxer_remote "<command>"   runs <command> on the server, stdin passed through
#   FLUXER_SERVER_DIR           folder holding compose.yaml, relative to the server user's home
# It needs jq here.
set -euo pipefail

name=SoloCrew
colour='#00584e' # the app icon's background (fork/macos/AppIcon.icon/icon.json) in sRGB
# Branding asset kind, then its file in fork/branding/.
images=(
  icon icon.png
  symbol symbol.png
  logo logo.png
  wordmark wordmark.png
  favicon favicon.png
  favicon_dark favicon-dark.png
  sign_in_backdrop sign-in-backdrop.png
)

branding="$(cd "$(dirname "$0")" && pwd)/branding"
env_file="${FLUXER_FORK_ENV:-$HOME/Agents/references/fluxer-fork.env}"
# shellcheck source=/dev/null
source "$env_file"
: "${FLUXER_SERVER_DIR:?set it in $env_file}"
relay="cd ~ && cd $(printf '%q' "$FLUXER_SERVER_DIR") && docker compose exec -T fluxer node /opt/fluxer/current/api/bin/operator-relay.mjs"

# Reads one request body (JSON) on stdin, sends it as METHOD PATH and fails unless the API answers 2xx.
send() {
  local response status
  response="$(jq -c --arg method "$1" --arg path "$2" --arg user "${USER:-}" \
    '{target: "operator", method: $method, path: $path, host_user: $user, body: .}' | fluxer_remote "$relay")"
  status="$(jq -r '.status' <<<"$response")"
  if [[ "$status" != 2?? ]]; then
    echo "!! $1 $2 failed with ${status}: $(jq -c '.relay_error // .body' <<<"$response")" >&2
    exit 1
  fi
}

for ((i = 0; i < ${#images[@]}; i += 2)); do
  test -s "$branding/${images[i + 1]}" # every file is there before anything changes
done

jq -n --arg name "$name" --arg colour "$colour" '{app_public: {branding: {product_name: $name, theme_color: $colour}}}' |
  send PATCH /admin/instance/config
echo "==> name $name, colour $colour"
for ((i = 0; i < ${#images[@]}; i += 2)); do
  kind="${images[i]}" file="${images[i + 1]}"
  base64 <"$branding/$file" | tr -d '\n' | jq -Rs --arg kind "$kind" '{kind: $kind, image: .}' |
    send POST /admin/instance/config/branding-assets
  echo "==> $kind: $file"
done
