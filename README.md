<div align="center">
  <img src="vibe/icon.png" alt="HA Viber Logo" width="120" />
  <h1>HA Viber</h1>
  <p>Mistral Vibe CLI in your Home Assistant sidebar. An unofficial community app.</p>

  [![GitHub Stars](https://img.shields.io/github/stars/ellite/ha-viber?style=flat-square)](https://github.com/ellite/ha-viber/stargazers)
  [![GitHub Contributors](https://img.shields.io/github/contributors/ellite/ha-viber?style=flat-square)](https://github.com/ellite/ha-viber/graphs/contributors)
  [![GitHub Sponsors](https://img.shields.io/github/sponsors/ellite?style=flat-square)](https://github.com/sponsors/ellite)
  [![Latest Release](https://img.shields.io/github/v/release/ellite/ha-viber?style=flat-square)](https://github.com/ellite/ha-viber/releases/latest)
  [![License](https://img.shields.io/badge/license-Unlicense-blue?style=flat-square)](LICENSE)

  [![Add repository to Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fellite%2Fha-viber)
</div>

---

[Mistral Vibe CLI](https://github.com/mistralai/mistral-vibe) in your Home Assistant sidebar, already wired to your
installation. Open the panel and ask it to inspect, troubleshoot or change your setup.

**Built on [magnusoverli/opencode](https://github.com/magnusoverli/opencode)** by Magnus Øverli and contributors.
Their Home Assistant MCP servers, language server, rules, skills and Assist bridge are the heart of this app; this
project swaps the agent for Mistral Vibe. See [credits and notices](vibe/NOTICE.md).

Not affiliated with or endorsed by Mistral AI, Home Assistant, Nabu Casa or the original project.

## Table of Contents

- [Before you install](#before-you-install)
- [Requirements](#requirements)
- [Install](#install)
- [What's in it](#whats-in-it)
- [Options](#options)
- [Safety](#safety)
- [Access token and screenshots](#access-token-and-screenshots)
- [Assist](#assist)
- [Languages](#languages)
- [Limits and status](#limits-and-status)
- [Updating Mistral Vibe](#updating-mistral-vibe)
- [Credits and license](#credits-and-license)

## Before you install

This gives an AI model access to your home.

- It can read your configuration, control devices and change files. It asks **for your approval** first, unless you
  switch that off (`skip_approvals`).
- What it reads (configuration, entity states, logs, screenshots) is sent to Mistral.
- The app has write access to your configuration folder and the Supervisor `manager` role, and runs without an
  AppArmor profile.
- The file protection is a safety net, not a sandbox: a shell command you approve can read anything the app can.

Keep backups, and read what you approve. No warranty; use it at your own risk.

## Requirements

- Home Assistant OS or Supervised (apps are not available on Container or Core installs)
- A Mistral API key. Usage is billed to your Mistral account under Mistral's terms
- Mistral Vibe includes a proprietary Mistral component, downloaded when the app is built (see
  [notices](vibe/NOTICE.md))
- `amd64` or `aarch64` (only `amd64` has been tested), and about 1.7 GB of disk space for the image

## Install

1. Go to **Settings > Apps > Install app > ⋮ > Repositories** and add `https://github.com/ellite/ha-viber`.
2. Install **HA Viber**. Your machine builds the image, so the first install takes a while.
3. Set `mistral_api_key` under **Configuration**, start the app and open **Viber** in the sidebar.

To try local changes instead, copy the `vibe` folder into your local apps folder (`/addons/` on Home Assistant OS,
often `/var/lib/homeassistant/apps/local/` on Supervised) as `ha_vibe`, then use **Check for updates**.

## What's in it

- `homeassistant` MCP server (up to ~70 tools), `homeassistant_native` (Home Assistant's MCP Server integration)
  and `ha_yaml` (YAML language server)
- `hab`, [zigporter](https://github.com/nordstad/zigporter) (through the `zigporter_run` tool), `yq`, `jq`, `rg`, `git`
- Home Assistant agent rules and five skills
- Copy and paste that works in the browser terminal
- Optional dashboard screenshots and an optional Assist integration

## Options

The [full guide](vibe/DOCS.md) covers setup, approvals, the terminal and troubleshooting.

| Option | Default | What it does |
|---|---|---|
| `mistral_api_key` | empty | Your Mistral key |
| `font_size` | 14 | Terminal font size |
| `mcp_tool_profile` | `full` | `compact`, `configuration` or `full` |
| `ha_mcp_enabled`, `native_ha_mcp_enabled`, `lsp_enabled` | on | Switch each MCP server |
| `restrict_sensitive_files` | on | Block secrets and internal storage from the file tools |
| `skip_approvals` | off | Run without approval prompts (see [Safety](#safety)) |
| `z2m_url`, `z2m_mqtt_topic` | empty, `zigbee2mqtt` | For zigporter with Zigbee2MQTT |
| `access_token` | empty | A long-lived token, used by the ESPHome tools and screenshots (see below) |
| `screenshot_enabled` | off | Dashboard screenshots |
| `assist_enabled`, `assist_vibe_model` | off | Assist integration (see below) |
| `assist_web_search` | off | Web search for Assist entities using a `mistral/*` model |

## Safety

- By default, file writes and shell commands outside a small read-only list ask first.
- 43 read-only MCP tools and the `ha_yaml` tools are pre-approved. Device control, config writes, ESPHome secrets,
  updates, zigporter and web search ask first by default.
- With `restrict_sensitive_files` on, `secrets.yaml`, `.storage/`, `.cloud/`, `ssl/`, `*.key` and `*.pem` are denied
  to the read, write and edit tools. The app's own credentials are always denied.
- The Supervisor token is removed from the agent's shell environment.
- Vibe's own auto-approve mode (`--yolo`) is disabled, because it also ignores the file protection.
- `skip_approvals` stops the routine prompts: files are changed, commands run and devices are controlled without
  asking. Protected files stay denied to the file tools, and shell commands naming them still ask. A command that
  reaches them indirectly (a script, for example) is **not** caught, and nobody is asked first. That includes the
  app's own credentials, such as your Mistral key and the Supervisor token. Leave it off unless you accept that.
- Deprecation rules are bundled with the app. The documentation and update tools fetch public pages from Home
  Assistant's websites when used.

## Access token and screenshots

`access_token` is a Home Assistant long-lived access token. The ESPHome tools need it, and so do screenshots. It is
used by whatever needs it as soon as it is filled in, and is kept out of the agent's shell and config files. It acts
as the user who created it, so consider a dedicated user with no more rights than you need.

Screenshots also need `screenshot_enabled` and the `full` tool profile. Every screenshot is sent to Mistral, with whatever is
on screen, and asks for approval first unless `skip_approvals` is on. Your model must accept images.

## Assist

Set `assist_enabled`, restart Home Assistant Core once, then add **HA Viber Assist** under
**Settings > Devices & services**. The app installs the integration into `custom_components` itself.

Each entity can use one of two kinds of model:

- `mistral/*` calls the Mistral API directly. It is faster and can use Home Assistant tools, and can search the web if
  `assist_web_search` is on. Searches run without asking, and web text could try to steer the model.
- `vibe/default` runs the request through the Vibe CLI without a terminal. It is a few seconds slower and text only,
  with Vibe's built-in tools denied. It suits AI Tasks.

The two may be billed differently by Mistral. Check your usage page and Mistral's current terms.

## Languages

The settings page and the HA Viber Assist setup screens are available in English, Portuguese (Portugal and Brazil),
French, Spanish, German, Italian, Turkish, Japanese and Chinese (Simplified and Traditional). The translations have
not been reviewed by native speakers: corrections are very welcome, as an issue or a pull request.

## Limits and status

- Early project, tested mainly on one Supervised `amd64` installation.
- zigporter has only been tried read-only (checks and device lists); renames, clean-ups and other changes are untested.
- The ESPHome tools have only been tried for listing devices; editing, building and flashing are untested.
- Not carried over from the original: the home briefing, decision notes and LAN access extras.

## Updating Mistral Vibe

The Vibe CLI version is pinned in `vibe/Dockerfile`, so everyone runs a tested one. To move to a new release:

1. Run `tests/run.sh <new version>`. It builds the image and tests it offline, with no API key and no live Home
   Assistant.
2. If everything passes, change `VIBE_VERSION` in `vibe/Dockerfile`.
3. Raise `version` in `vibe/config.yaml`, add a line to `vibe/CHANGELOG.md`, and try it on a real installation.

Updating Vibe from inside the terminal does not last: the next restart brings back the version in the image.

## Credits and license

HA Viber is released into the public domain under the [Unlicense](LICENSE), like the project it is built on.
Code from other projects keeps its own license: see [vibe/NOTICE.md](vibe/NOTICE.md).
