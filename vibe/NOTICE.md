# Credits and third-party notices

HA Viber itself is released under the Unlicense (see `LICENSE` in the repository). The items below that come from
other projects keep their own terms.

## The project this is built on

This app is derived from **[magnusoverli/opencode](https://github.com/magnusoverli/opencode)** ("HA OpenCode"),
by Magnus Øverli and contributors, released into the public domain under the
[Unlicense](https://github.com/magnusoverli/opencode/blob/main/UNLICENSE). It was taken from commit
`b9cb0fb27aca3a3ef7e044804872ab1e2e801c7f` (2026-11-25). Most of what makes this app useful is their work.

Taken from it, unchanged or lightly modified:

- the Home Assistant MCP server and the native MCP proxy (`rootfs/opt/ha-mcp-server/`)
- the Home Assistant YAML language server (`rootfs/opt/ha-lsp-server/`) and deprecation patterns (`rootfs/opt/shared/`)
- the zigporter wrapper and Zigbee2MQTT compatibility overlay (`compat/zigporter/`, `rootfs/opt/zigporter/`)
- the terminal clipboard script and tmux setup (`rootfs/opt/ttyd/clipboard.js`, `rootfs/etc/tmux.conf`)

Adapted from it:

- the Assist bridge and Home Assistant integration (`rootfs/opt/ha-assist/`)
- the agent rules, MCP instructions and skills (`rootfs/opt/ha-guidance/`)

Contributors to the original project:
[edouardkleinhans](https://github.com/edouardkleinhans), [Rahulsharma0810](https://github.com/Rahulsharma0810),
[benwestrate](https://github.com/benwestrate), [sim-san](https://github.com/sim-san),
[kenh1972](https://github.com/kenh1972), [lchfabbri](https://github.com/lchfabbri),
[mabratland](https://github.com/mabratland). The exact-text patch code is adapted from
[jameswgm87](https://github.com/jameswgm87)'s work in the original project's PR #213.

This project is not made by, affiliated with or endorsed by the authors of the original project. Please report
problems with this app here, not to them.

## zigporter (code included in this repository)

`compat/zigporter/` contains code from [zigporter](https://github.com/nordstad/zigporter), under the MIT License:

```
MIT License

Copyright (c) 2026 Even Nordstad

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Software downloaded when the app is built

These are **not** included in this repository. Your own machine downloads them from their publishers while building
the image, and each keeps its own license.

| Component | License | Source |
|---|---|---|
| Mistral Vibe CLI | Apache-2.0 | https://github.com/mistralai/mistral-vibe |
| `mistralai-vibe-harness` (installed by Vibe) | **Proprietary** (Mistral) | PyPI |
| hab, by [balloob](https://github.com/balloob) | Apache-2.0 (as stated in its README) | https://github.com/balloob/home-assistant-build-cli |
| zigporter | MIT | https://github.com/nordstad/zigporter |
| Go modules compiled into hab (built from source on your machine) | their own licenses | hab's `go.mod` |
| ttyd | MIT | https://github.com/tsl0922/ttyd |
| yq | MIT | https://github.com/mikefarah/yq |
| Node.js and npm | MIT (npm: Artistic-2.0) | https://github.com/nodejs/node |
| uv | MIT or Apache-2.0 | https://github.com/astral-sh/uv |
| Home Assistant base image | Apache-2.0 | https://github.com/home-assistant/docker-base |
| tmux, git, ripgrep, jq, Python, Chromium headless shell, Liberation and Noto fonts | their own licenses (Debian packages) | https://www.debian.org |
| npm dependencies (MCP SDK, ws, zod, puppeteer-core, yaml and others) | mostly MIT; also ISC, BSD, 0BSD, Apache-2.0, MPL-2.0 | `package-lock.json` files |
| Python dependencies of Vibe and zigporter | their own licenses | PyPI |

Because of the proprietary component and the many bundled licenses, **do not publish prebuilt images** of this app
without reviewing those terms. Publishing the source, and letting each user build it, does not redistribute them.

## Names and artwork

The cat icon was drawn for this project. "Mistral", "Mistral Vibe" and "Home Assistant" are names and trademarks of
their respective owners and are used only to say what this app works with. This is an unofficial community project,
not affiliated with or endorsed by Mistral AI, Nabu Casa or the Open Home Foundation.
