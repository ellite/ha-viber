# HA Viber

Mistral Vibe CLI in your sidebar, connected to your Home Assistant. This is an unofficial community app.

**It gives an AI model access to your home.** It can read your configuration, control devices and change files, asking
for your approval first unless you switch that off. What it reads is sent to Mistral. Keep backups and read what you approve.

## Getting started

1. Under **Configuration**, set **Mistral API key**. Usage is billed to your Mistral account.
2. Start the app. The first start after installing can take a moment.
3. Open **Viber** in the sidebar and type your request, for example:
   - "Which entities are unavailable, and why might that be?"
   - "Explain what my morning automation does."
   - "Check my configuration for errors."

Your Home Assistant configuration is available to the assistant as `/homeassistant`.

## Using the terminal

- **Copy:** select text with the mouse. If your browser asks for a click, press **Copy to clipboard**.
- **Paste:** `Ctrl+V` or `Ctrl+Shift+V`.
- **Closing the tab** keeps the session running. Restarting the app ends it.
- **If Vibe exits,** press `Enter` to start it again.

## Approvals

Reading is mostly automatic: file reads, a short list of read-only shell commands and the read-only Home Assistant
tools. Writing files, other shell commands, controlling devices, changing configuration, updates, zigporter and web
search ask you first.

If the prompts get in the way, switch on **Skip approval prompts** and restart the app. The assistant then changes
files, runs commands, controls devices, searches the web and applies updates without asking. What still holds:

- the file tools cannot open protected files;
- a shell command that names a protected file still asks, and so does reading ESPHome secrets.

What does not: a command can reach protected files indirectly, including your Mistral key and the app's Supervisor
token, and you will not be asked first. A mistake or a malicious instruction hidden in a log or web page would run
unchecked. Keep backups, and switch it off again when you do not need it.

Vibe's own auto-approve mode (`--yolo`, or cycling modes in the terminal) is disabled in this app, because it also
ignores the file protection.

## Tool profile

| Profile | What the assistant gets |
|---|---|
| `compact` | State, history, diagnostics |
| `configuration` | The above, plus documentation, validation and safe config writes |
| `full` | Everything, including device control, administration, updates, firmware and screenshots |

A smaller profile also uses fewer tokens.

## Protecting secrets

With **Protect sensitive files** on, the read, write and edit tools cannot open `secrets.yaml`, `.storage/`,
`.cloud/`, `ssl/`, `*.key` or `*.pem`. This is a safety net, not a sandbox: a shell command you approve can read
anything the app can. The app's own credentials stay blocked from the file tools even with the option off.

## Access token

Some features need a Home Assistant long-lived access token:

1. Open your Home Assistant profile, go to **Security** and create a **long-lived access token**.
2. Paste it into **Long-lived access token** and restart the app.

It is used by the ESPHome tools and by screenshots. It acts as the user who created it, so give it no more rights
than you need. The ESPHome tools may require an administrator.

## Screenshots

Set the access token, switch on **Screenshots**, use the `full` tool profile and restart. Then ask, for example,
"Take a screenshot of my mobile dashboard and describe it." Each screenshot asks for approval unless **Skip approval prompts** is on. The whole picture,
including names and who is home, is sent to Mistral. Your model must accept images.

## Zigbee

Zigbee tasks use [zigporter](https://github.com/nordstad/zigporter). For Zigbee2MQTT, fill in
**Zigbee2MQTT address**, and change **Zigbee2MQTT topic** only if yours is not `zigbee2mqtt`.

The address has the form `http://<hostname>:<port>`:

- **Hostname:** shown on the Zigbee2MQTT app's Info page. For the official app it is usually
  `45df7312-zigbee2mqtt`.
- **Port:** `frontend` > `port` in Zigbee2MQTT's `configuration.yaml`. In the official app it is usually `8099`.

## Assist (experimental)

1. Set the API key, switch on **Enable Assist integration** and restart the app.
2. Restart Home Assistant Core.
3. Go to **Settings > Devices & services** and set up **HA Viber Assist**.
4. Add a conversation agent, an AI data task, or both.

| Model | How it runs | Use it for |
|---|---|---|
| `mistral/*` | Directly through the Mistral API; can use Home Assistant tools | Conversation |
| `vibe/default` | Through the Vibe CLI; slower, text only | AI Tasks |

The two may be billed differently. Check your Mistral usage page.

**Web search:** switch on **Web search in Assist** and restart the app. Entities using a `mistral/*` model that supports
tools, AI Tasks included, can then search the web. Searches are billed to your Mistral account and do not ask first. A
web page could contain text that tries to make the model control devices you exposed to Assist, so expose only what you
are comfortable with. `vibe/default` cannot search.

## Your own instructions

Put standing instructions in `/data/workspace/AGENTS.local.md`; you can ask the assistant to create it. They are added
to its rules at the next app start. `/data/workspace/AGENTS.md` and `/data/workspace/.vibe/config.toml` are rewritten
at every start, so don't edit those.

## Troubleshooting

- **An option is missing after an update:** check for updates and update the app; a rebuild alone may not show it.
- **A tool is missing:** check the tool profile and the switch for that feature, then restart the app.
- **Screenshot fails:** check the token, and that Home Assistant's internal URL is a direct address.
- **Assist is not offered:** restart Home Assistant Core, not only the app, and check the app log.
- **Anything else:** open an issue at https://github.com/ellite/ha-viber/issues with the app log. Remove tokens and
  personal details first.
