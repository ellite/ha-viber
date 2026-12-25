# Changelog

## 1.0.5

- Mistral Vibe CLI 3.2.9

## 1.0.4

- Mistral Vibe CLI 3.2.7
- Vibe's web search asks before running, unless **Skip approval prompts** is on
- New option **Web search in Assist** (off by default) for Assist entities using a `mistral/*` model

## 1.0.3

- Shift+Enter adds a new line in Vibe; Enter still sends the prompt (tmux extended keys are on)

## 1.0.2

- Mistral Vibe CLI 3.2.1

## 1.0.1

- Mistral Vibe CLI 3.2.0
- `jq` now asks before reading `secrets.yaml` or the Mistral API key, and `rg` before reading `secrets.yaml` when the file is named (searching its folder with `rg` still shows it without asking)

## 1.0.0

First public release.

- Mistral Vibe CLI 3.1.5 in a sidebar terminal, with copy and paste
- Home Assistant MCP server, native MCP proxy and YAML language server
- `hab`, zigporter, `yq`, `jq`, `rg` and `git`
- Home Assistant agent rules and skills
- Approval prompts and protection for sensitive files, with an option to skip the prompts
- Optional dashboard screenshots
- Optional Assist integration (conversation agent and AI Task)
- Settings and Assist setup in English, Portuguese (Portugal and Brazil), French, Spanish, German, Italian, Turkish, Japanese and Chinese (Simplified and Traditional)

Based on [magnusoverli/opencode](https://github.com/magnusoverli/opencode). See `NOTICE.md` for credits.
