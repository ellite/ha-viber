#!/usr/bin/env bash
# Build the app image and test it offline: no API key, no network, nothing touches a real Home Assistant.
#
#   tests/run.sh            test the Vibe version pinned in vibe/Dockerfile
#   tests/run.sh 3.2.0      try another Vibe version before changing the pin
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd)
VERSION=${1:-$(sed -n 's/^ARG VIBE_VERSION="\(.*\)"$/\1/p' "$ROOT/vibe/Dockerfile")}
[ -n "$VERSION" ] || { echo "No Vibe version given or pinned." >&2; exit 2; }
IMAGE=ha-viber-test:$VERSION

echo "== building $IMAGE (zigporter's own compatibility test runs during the build)"
docker build -q --build-arg VIBE_VERSION="$VERSION" -t "$IMAGE" "$ROOT/vibe" >/dev/null || { echo "BUILD FAILED"; exit 1; }

failed=()
# usage: run <name> <command inside the container>
run() {
    echo "== $1"
    docker run --rm --network none -v "$ROOT:/repo:ro" --entrypoint bash "$IMAGE" -c "$2" || failed+=("$1")
}
run version    "v=\$(vibe --version); echo \"  \$v\"; case \"\$v\" in *'$VERSION'*) ;; *) exit 1 ;; esac"
run config     "python3 /repo/tests/test_config.py"
run protection "python3 /repo/tests/test_protection.py"
run migration  "python3 /repo/tests/test_migration.py"
run install    "python3 /repo/tests/test_install.py"
run assist-api "node /repo/tests/test_assist_api.mjs"
run assist-cli "cd /tmp; SCRIPT='[{\"text\":\"Hello there\"},{\"text\":\"Second answer\"},{\"tool\":\"bash\",\"args\":{\"command\":\"touch /tmp/pwned\"}},{\"text\":\"ok done\"}]' python3 /repo/tests/lib/mock_model.py & sleep 1; node /repo/tests/test_assist_cli.mjs && test ! -e /tmp/pwned"

echo
if [ ${#failed[@]} -eq 0 ]; then echo "ALL PASSED with Vibe $VERSION"; else echo "FAILED with Vibe $VERSION: ${failed[*]}"; exit 1; fi
