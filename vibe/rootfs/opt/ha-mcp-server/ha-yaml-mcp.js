#!/usr/bin/env node
// MCP wrapper around the bundled Home Assistant YAML language server (/opt/ha-lsp-server).
// Read-only: it opens a document (file or in-memory draft) in a short-lived LSP session and
// returns diagnostics / completions / hover / definition. It never writes files.
import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { posix } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

const WORKSPACE = process.env.HA_YAML_WORKSPACE || "/homeassistant";
const LSP_SERVER = process.env.HA_YAML_LSP_SERVER || "/opt/ha-lsp-server/server.js";
const MAX_DOCUMENT_BYTES = 1024 * 1024;
const MAX_ITEMS = 100;
const METHODS = { diagnostics: "textDocument/diagnostic", completions: "textDocument/completion",
  hover: "textDocument/hover", definition: "textDocument/definition" };

export function documentPath(input, root = WORKSPACE) {
  if (typeof input !== "string" || input.includes("\0") || input.includes("\\")) throw new Error("A YAML path is required");
  const path = posix.resolve(root, input);
  if (!path.startsWith(`${root}/`) || !/\.ya?ml$/.test(path)) throw new Error("LSP files must be YAML inside the Home Assistant workspace");
  const parts = path.slice(root.length + 1).split("/");
  if (parts.some((part) => [".storage", ".cloud", "ssl", "secrets.yaml", "secrets.yml"].includes(part))) {
    throw new Error("LSP access to sensitive files is denied");
  }
  return path;
}

export async function readDocument(input, text, root = WORKSPACE) {
  const path = documentPath(input, root);
  if (text !== undefined) {
    if (typeof text !== "string" || Buffer.byteLength(text) > MAX_DOCUMENT_BYTES) throw new Error("LSP document exceeds its size limit");
    return { path, text };
  }
  const handles = [];
  try {
    // Directory descriptors anchor every component, so a rename race cannot escape the workspace.
    let parent = await open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    handles.push(parent);
    const parts = path.slice(root.length + 1).split("/");
    for (const part of parts.slice(0, -1)) {
      parent = await open(`/proc/self/fd/${parent.fd}/${part}`, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
      handles.push(parent);
    }
    const file = await open(`/proc/self/fd/${parent.fd}/${parts.at(-1)}`, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    handles.push(file);
    const info = await file.stat();
    if (!info.isFile() || info.size > MAX_DOCUMENT_BYTES) throw new Error("LSP requires a bounded regular YAML file");
    const buffer = Buffer.alloc(MAX_DOCUMENT_BYTES + 1);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    if (bytesRead > MAX_DOCUMENT_BYTES) throw new Error("LSP document exceeds its size limit");
    return { path, text: buffer.subarray(0, bytesRead).toString("utf8") };
  } finally {
    await Promise.all(handles.map((file) => file.close()));
  }
}

// One short-lived language-server process per request, speaking LSP over stdio.
export function requestLsp(method, document, position, signal, { server = LSP_SERVER, env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    const deadline = AbortSignal.timeout(15000);
    const cancel = signal ? AbortSignal.any([signal, deadline]) : deadline;
    const child = spawn(process.execPath, [server, "--stdio"], {
      stdio: ["pipe", "pipe", "ignore"],
      env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/tmp", LANG: "C.UTF-8",
        ...(env.SUPERVISOR_TOKEN ? { SUPERVISOR_TOKEN: env.SUPERVISOR_TOKEN } : {}) } });
    let buffer = Buffer.alloc(0);
    let nextId = 1;
    const pending = new Map();
    let done = false;
    const finish = (error, value) => {
      if (done) return;
      done = true;
      cancel.removeEventListener("abort", onAbort);
      child.kill("SIGKILL");
      for (const p of pending.values()) p.reject(new Error("LSP session closed"));
      error ? reject(error) : resolve(value);
    };
    const onAbort = () => finish(new Error("LSP request cancelled or timed out"));
    cancel.addEventListener("abort", onAbort, { once: true });
    const write = (message) => {
      const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...message }));
      child.stdin.write(Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`), body]));
    };
    const request = (name, params) => new Promise((res, rej) => { const id = nextId++; pending.set(id, { resolve: res, reject: rej }); write({ id, method: name, params }); });
    const notify = (name, params) => write({ method: name, params });
    child.on("error", (error) => finish(error));
    child.on("exit", () => finish(new Error("LSP server exited")));
    child.stdout.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        const end = buffer.indexOf("\r\n\r\n");
        if (end < 0) return;
        const length = Number(/Content-Length: *(\d+)/i.exec(buffer.subarray(0, end).toString())?.[1]);
        if (!Number.isFinite(length) || length > 8 * 1024 * 1024) return finish(new Error("Invalid LSP frame"));
        if (buffer.length < end + 4 + length) return;
        const message = JSON.parse(buffer.subarray(end + 4, end + 4 + length).toString());
        buffer = buffer.subarray(end + 4 + length);
        if (message.id !== undefined && message.method) write({ id: message.id, error: { code: -32601, message: "Method not found" } });
        else if (message.id !== undefined && pending.has(message.id)) {
          const p = pending.get(message.id); pending.delete(message.id);
          message.error ? p.reject(new Error(message.error.message || "LSP error")) : p.resolve(message.result);
        }
      }
    });
    (async () => {
      await request("initialize", { processId: null, rootUri: pathToFileURL(WORKSPACE).href, capabilities: {} });
      notify("initialized", {});
      let result;
      if (method === "homeassistant/health") result = await request(method);
      else {
        const uri = pathToFileURL(document.path).href;
        notify("textDocument/didOpen", { textDocument: { uri, languageId: "yaml", version: 1, text: document.text } });
        result = await request(method, { textDocument: { uri }, ...(position ? { position } : {}) });
        notify("textDocument/didClose", { textDocument: { uri } });
      }
      finish(null, result);
    })().catch((error) => finish(error));
  });
}

const positionProps = { line: { type: "integer", minimum: 0 }, character: { type: "integer", minimum: 0 } };
const documentProps = {
  path: { type: "string", description: "YAML path relative to /homeassistant, or an absolute path inside it" },
  text: { type: "string", description: "Optional in-memory YAML draft; no file is written" },
};
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
export const TOOLS = [
  { name: "status", description: "Check the real Home Assistant YAML language server and its authenticated HA connection.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: READ_ONLY },
  ...Object.keys(METHODS).map((name) => {
    const positioned = name !== "diagnostics";
    return { name, annotations: READ_ONLY,
      description: `Home Assistant YAML ${name} through the language server. Reads a workspace file or validates supplied in-memory text; never writes files. Positions use zero-based lines and UTF-16 character offsets.`,
      inputSchema: { type: "object", additionalProperties: false,
        properties: { ...documentProps, ...(positioned ? positionProps : {}) }, required: positioned ? ["path", "line", "character"] : ["path"] } };
  }),
];

export async function callTool(name, input = {}, signal, deps = { request: requestLsp, load: readDocument }) {
  if (name === "status") return JSON.stringify(await deps.request("homeassistant/health", null, null, signal));
  const method = METHODS[name];
  if (!method) throw new Error(`Unknown tool: ${name}`);
  const document = await deps.load(input.path, input.text);
  const positioned = name !== "diagnostics";
  const lines = document.text.split("\n");
  if (positioned && (!Number.isInteger(input.line) || !Number.isInteger(input.character) || input.line < 0 || input.line >= lines.length
    || input.character < 0 || input.character > lines[input.line].length)) throw new Error("LSP position is outside the document");
  let result = await deps.request(method, document, positioned ? { line: input.line, character: input.character } : null, signal);
  if (name === "definition" && result) {
    result = (Array.isArray(result) ? result : [result]).filter((entry) => {
      try { documentPath(fileURLToPath(entry.uri ?? entry.targetUri)); return true; } catch { return false; }
    });
  }
  const items = Array.isArray(result) ? result : result?.items;
  const total = items?.length;
  if (items) result = Array.isArray(result) ? items.slice(0, MAX_ITEMS) : { ...result, items: items.slice(0, MAX_ITEMS) };
  const content = JSON.stringify({ path: document.path, result, ...(total !== undefined ? { total, truncated: total > MAX_ITEMS } : {}) });
  if (Buffer.byteLength(content) > 256 * 1024) throw new Error("LSP response is too large; use a more specific query");
  return content;
}

async function main() {
  const server = new Server({ name: "ha-yaml", version: "1.0.0" }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));
  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    try { return { content: [{ type: "text", text: await callTool(request.params.name, request.params.arguments, extra?.signal) }] }; }
    catch (error) { return { isError: true, content: [{ type: "text", text: error.message }] }; }
  });
  await server.connect(new StdioServerTransport());
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((error) => { console.error(error); process.exit(1); });
