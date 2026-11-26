# Home Assistant workspace

The Home Assistant configuration is mounted at `/homeassistant`.
Use that absolute path for file reads, edits, searches, and shell commands.

The current working directory (`/data/workspace`) is an isolated workspace, not the
configuration directory. Do not create project configuration, `.vibe` folders or
plugins in `/homeassistant`.

When the `ha_yaml_*` tools are available, use their language server for Home Assistant
YAML diagnostics, completion, hover and definitions. They accept an existing YAML path
or optional in-memory draft text and never write files. Check drafts before approved
changes and request fresh diagnostics after edits; report a failed HA/LSP connection
rather than treating it as a clean validation. `ha_yaml_status` verifies the live HA
connection.

For read-only Zigbee checks and device dependency inspection, use the
`homeassistant_zigporter_run` MCP tool (`command: "check"` or `"inspect <device> --json"`).
`inspect` requires a device; `check` is migration preflight and requires Z2M even on
otherwise healthy ZHA-only installations. The agent shell does not hold HA credentials:
do not create credential files or run `zigporter setup` to bypass this. The tool also
supports changes: use only check/inspect for read-only investigation and obtain approval
before any supported mutation.
