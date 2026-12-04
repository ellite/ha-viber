ARG BUILD_FROM=ghcr.io/home-assistant/base-debian:trixie
ARG NODE_VERSION=24
FROM node:${NODE_VERSION}-trixie-slim AS node-runtime

# hab: Home Assistant build CLI (pinned release, built from source for the target arch)
FROM golang:1.27-trixie AS hab-builder
ARG HAB_VERSION=1.10.0
ARG HAB_REVISION=7c2883b7cca0d57db87eea82ed7e8dfefcbcceb2
RUN git clone --depth 1 --branch "${HAB_VERSION}" https://github.com/balloob/home-assistant-build-cli.git /src \
    && test "$(git -C /src rev-parse HEAD)" = "${HAB_REVISION}"
WORKDIR /src
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w -X main.version=${HAB_VERSION}" -o /hab .

FROM ${BUILD_FROM}
# Pinned so everyone runs the tested version. To upgrade: tests/run.sh <new version>, then change this line.
ARG VIBE_VERSION="3.2.1"

COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates curl git tmux python3 python3-venv ripgrep jq \
        chromium-headless-shell fonts-liberation fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*

# The screenshot tool looks for /usr/bin/chromium; the headless-only build is enough and smaller.
RUN ln -s /usr/bin/chromium-headless-shell /usr/bin/chromium

# ttyd is not packaged in Debian; use the upstream static release.
ARG TTYD_VERSION=1.7.7
RUN ARCH=$(dpkg --print-architecture | sed 's/amd64/x86_64/;s/arm64/aarch64/') \
    && curl -fsSL --retry 3 "https://github.com/tsl0922/ttyd/releases/download/${TTYD_VERSION}/ttyd.${ARCH}" -o /usr/bin/ttyd \
    && chmod +x /usr/bin/ttyd && ttyd --version

# npm only for installing the MCP server dependencies.
COPY --from=node-runtime /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm

# Mistral Vibe via uv (Vibe needs a GIL build of Python >= 3.12; uv fetches 3.14).
ENV UV_TOOL_DIR=/opt/uv/tools \
    UV_TOOL_BIN_DIR=/usr/local/bin \
    UV_PYTHON_INSTALL_DIR=/opt/uv/python
RUN python3 -m venv /opt/uv-bootstrap \
    && /opt/uv-bootstrap/bin/pip install --no-cache-dir uv \
    && /opt/uv-bootstrap/bin/uv tool install --python 3.14 "mistral-vibe==${VIBE_VERSION}" \
    && vibe --version

COPY --from=hab-builder /hab /usr/local/bin/hab

# yq (mikefarah): tolerates Home Assistant's !include/!secret tags, unlike PyYAML.
ARG YQ_VERSION=v4.54.3
RUN ARCH=$(dpkg --print-architecture) \
    && curl -fsSL --retry 3 "https://github.com/mikefarah/yq/releases/download/${YQ_VERSION}/yq_linux_${ARCH}" -o /usr/local/bin/yq \
    && chmod +x /usr/local/bin/yq && yq --version | grep -q mikefarah

# zigporter (Zigbee toolkit) in its own venv, plus the hash-checked Z2M compatibility overlay.
ARG ZIGPORTER_VERSION=1.4.2
COPY compat/zigporter /tmp/zigporter-compat
RUN python3 -m venv /opt/zigporter-venv \
    && /opt/zigporter-venv/bin/pip install --no-cache-dir "zigporter==${ZIGPORTER_VERSION}" \
    && /opt/zigporter-venv/bin/zigporter --version \
    && /opt/zigporter-venv/bin/python3 /tmp/zigporter-compat/apply_patch.py \
    && ZIGPORTER_TEST_PACKAGE="$(/opt/zigporter-venv/bin/python3 -c 'import zigporter; from pathlib import Path; print(Path(zigporter.__file__).parent.parent)')" \
       /opt/zigporter-venv/bin/python3 /tmp/zigporter-compat/test_compat.py \
    && rm -rf /tmp/zigporter-compat

COPY rootfs/opt/ha-mcp-server/package*.json /opt/ha-mcp-server/
COPY rootfs/opt/ha-lsp-server/package*.json /opt/ha-lsp-server/
RUN (cd /opt/ha-mcp-server && npm ci --omit=dev --no-audit --no-fund) \
    && (cd /opt/ha-lsp-server && npm ci --omit=dev --no-audit --no-fund) \
    && npm cache clean --force

COPY rootfs /
COPY NOTICE.md /usr/share/doc/ha-vibe/NOTICE.md
# Custom ttyd page (served with -I): ttyd's UI is one HTML file compiled into the
# binary, so dump it from a short-lived instance and splice in the clipboard script.
RUN set -e; \
    ttyd -p 18099 -i lo bash & \
    TTYD_PID=$!; ok=0; \
    for i in $(seq 1 50); do \
        if curl -fsS -o /tmp/ttyd-index.html http://127.0.0.1:18099/; then ok=1; break; fi; \
        sleep 0.2; \
    done; \
    kill "$TTYD_PID"; [ "$ok" = "1" ]; \
    python3 /opt/ttyd/inject.py /tmp/ttyd-index.html /opt/ttyd/index.html /opt/ttyd/clipboard.js; \
    rm -f /tmp/ttyd-index.html

RUN chmod +x /etc/s6-overlay/s6-rc.d/vibe-terminal/run /etc/s6-overlay/s6-rc.d/vibe-assist/run /usr/local/bin/vibe-session /usr/local/bin/zigporter

HEALTHCHECK --interval=60s --timeout=5s --start-period=30s \
    CMD curl -fsS --max-time 4 http://127.0.0.1:8099/ >/dev/null || exit 1
