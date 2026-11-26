## What this add-on does not provide

This is the HA Viber app, not the OpenCode one. These parts of the rules above are
**not installed here** — do not attempt them, and tell the user if a request needs them:

- The generated install briefing and the decision-notes digest are not loaded at
  start. `recall_decisions` / `remember_decision` may exist but nothing is
  injected for you, so look notes up explicitly when it matters.

Available (in addition to the MCP tools): the `yq` CLI (use it for reading YAML; it understands `!include`,
`!secret` and the other Home Assistant tags that PyYAML rejects), `hab`, `jq`, `rg`
and `git`. Your tools are named `homeassistant_<tool>` and
`homeassistant_native_<tool>`.

The working directory is an isolated workspace. Use absolute `/homeassistant/...`
paths for configuration files. Secret and internal files (`secrets.yaml`,
`.storage/`, `.cloud/`, `ssl/`, `*.key`, `*.pem`) are blocked by policy; do not try
to work around the block with shell commands.
