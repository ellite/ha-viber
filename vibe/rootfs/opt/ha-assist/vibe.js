// Backend that runs each model turn through the real Mistral Vibe CLI in headless mode, so the usage
// is Vibe usage. Intended for non-interactive AI Tasks: every run costs a couple of seconds of CLI
// start-up, and the CLI cannot be stripped of its coding tools, so they are denied by policy and the
// model is told to answer in text. HA's tools are never offered to this backend (tools: false).
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const VIBE_PROVIDER = "vibe";
const NO_TOOLS_NOTE = "\n\nAnswer directly in plain text. Do not use any tools, files, shell or code execution; none are available to you.";

export function writeVibeHome(home, apiKey, { model, extraConfig = "" } = {}) {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  // Isolated from the interactive terminal's config: no MCP servers, no connectors, no telemetry,
  // and every built-in tool denied (they cannot be removed from the model's tool list).
  const denied = ["bash", "read_file", "write_file", "edit", "skill", "run_typescript", "search_tool_functions", "wait", "todo", "unified_harness_scratchpad", "web_search", "web_fetch"]
    .map((name) => `[tools.${name}]\npermission = "never"\n`).join("\n");
  writeFileSync(join(home, "config.toml"), [
    "enable_telemetry = false", "enable_update_checks = false", "enable_mcp = false", "enable_connectors = false",
    'default_agent = "ask"', extraConfig, "", denied].join("\n"), { mode: 0o600 });
  if (apiKey) writeFileSync(join(home, ".env"), `MISTRAL_API_KEY=${apiKey}\n`, { mode: 0o600 });
}

export function pruneOld(directory, maxAgeMs, now = Date.now()) {
  let names = [];
  try { names = readdirSync(directory); } catch { return 0; }
  let removed = 0;
  for (const name of names) {
    const path = join(directory, name);
    try { if (now - statSync(path).mtimeMs > maxAgeMs) { rmSync(path, { recursive: true, force: true }); removed++; } } catch { /* ignore */ }
  }
  return removed;
}

const textOf = (content) => (typeof content === "string" ? content
  : (Array.isArray(content) ? content : []).filter((p) => p?.type === "text").map((p) => p.text).join(""));

// Mistral-format messages (as built by toMistralMessages) -> a system prompt and one prompt text.
export function buildPrompt(messages) {
  const system = messages.filter((m) => m.role === "system").map((m) => textOf(m.content)).join("\n\n");
  const turns = messages.filter((m) => m.role === "user" || m.role === "assistant");
  if (!turns.length) throw new Error("No user message");
  if (turns.length === 1) return { system, prompt: textOf(turns[0].content) };
  const transcript = turns.slice(0, -1).map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${textOf(m.content)}`).join("\n\n");
  return { system, prompt: `Conversation so far:\n\n${transcript}\n\nReply to the latest message.\n\nLatest message:\n${textOf(turns.at(-1).content)}` };
}

// Vibe's --output json prints the session's entries; keep the assistant text of the last turn.
export function parseOutput(stdout) {
  const entries = JSON.parse(stdout);
  if (!Array.isArray(entries)) throw new Error("Unexpected Vibe output");
  let start = 0;
  entries.forEach((entry, index) => { if (entry?.type === "message" && entry.role === "user") start = index + 1; });
  return entries.slice(start).filter((e) => e?.type === "message" && e.role === "assistant")
    .map((e) => textOf(e.content)).join("").trim();
}

export function createVibe({ home = "/data/vibe-assist", apiKey, binary = "vibe", model, extraConfig = "", timeoutMs = 115000,
  maxParallel = 2, spawnImpl = spawn, retainMs = 24 * 3600 * 1000 } = {}) {
  writeVibeHome(home, apiKey, { model, extraConfig });
  let running = 0;
  const waiters = [];
  const acquire = async () => { if (running >= maxParallel) await new Promise((resolve) => waiters.push(resolve)); running++; };
  const release = () => { running--; waiters.shift()?.(); };
  let runs = 0;
  return {
    async models() {
      return [{ id: "default", providerID: VIBE_PROVIDER, name: "Mistral Vibe CLI (Vibe credits, slower, text only)", tools: false }];
    },
    async *chat({ messages, tools = [], signal }) {
      if (tools.length) throw new Error("vibe_backend_has_no_tools");
      const { system, prompt } = buildPrompt(messages);
      await acquire();
      const work = mkdtempSync(join(tmpdir(), "vibe-assist-"));
      try {
        if (++runs % 25 === 0) pruneOld(join(home, "logs", "session"), retainMs);
        writeFileSync(join(work, "system.md"), system + NO_TOOLS_NOTE, { mode: 0o600 });
        writeFileSync(join(work, "prompt.md"), prompt, { mode: 0o600 });
        const cwd = join(work, "empty");
        mkdirSync(cwd);
        const args = ["-p", "--prompt-file", join(work, "prompt.md"), "--system-prompt-file", join(work, "system.md"),
          "--output", "json", "--max-turns", "3", "--workdir", cwd, "--trust", ...(model ? ["--model", model] : [])];
        const cancel = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
        const text = await new Promise((resolve, reject) => {
          const child = spawnImpl(binary, args, { cwd, stdio: ["ignore", "pipe", "ignore"],
            env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/data", VIBE_HOME: home, LANG: "C.UTF-8" } });
          let out = "";
          const onAbort = () => { child.kill("SIGKILL"); reject(new Error("vibe_cancelled_or_timed_out")); };
          cancel.addEventListener("abort", onAbort, { once: true });
          child.stdout.on("data", (chunk) => { out += chunk; if (out.length > 8 * 1024 * 1024) onAbort(); });
          child.on("error", reject);
          child.on("close", (code) => {
            cancel.removeEventListener("abort", onAbort);
            if (code !== 0) return reject(new Error(`vibe_exit_${code}`));
            try { resolve(parseOutput(out)); } catch (error) { reject(error); }
          });
        });
        if (!text) throw new Error("vibe_empty_reply");
        yield { type: "text", text };
        yield { type: "calls", calls: [] };
      } finally {
        rmSync(work, { recursive: true, force: true });
        release();
      }
    },
  };
}
