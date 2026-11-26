// Prints the tool names an MCP stdio server offers: `node list-tool-names.mjs <command> [args...]`.
// Used at startup to pre-approve tools one by one (Vibe's approval rules have no wildcard).
// Prints nothing if the server cannot answer, so its tools keep asking.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const [command, ...args] = process.argv.slice(2);
const child = spawn(command, args, { stdio: ["pipe", "pipe", "ignore"] });
const done = () => { child.kill("SIGKILL"); process.exit(0); };
setTimeout(done, 15000);
child.on("error", done);
child.on("close", done);
child.stdin.on("error", done);

const send = (message) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
createInterface({ input: child.stdout }).on("line", (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message.id === 1) {
    send({ method: "notifications/initialized" });
    send({ id: 2, method: "tools/list", params: {} });
  } else if (message.id === 2) {
    const names = (message.result?.tools ?? []).map((tool) => tool.name).filter((name) => /^[A-Za-z0-9_-]+$/.test(name));
    process.stdout.write(names.join("\n"), done);
  }
});
send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "ha-viber-startup", version: "1" } } });
