import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
const A = "/opt/ha-assist/";
const { createVibe, buildPrompt, parseOutput } = await import(A + "vibe.js");
const { startAssistHttp } = await import(A + "assist-http.js");
const { failureReason } = await import(A + "assist-service.js");

// The web tools must be denied too: nobody is there to approve them, and Vibe runs web_search by default.
createVibe({ home: "/tmp/vibe-assist-deny", apiKey: "x" });
for (const tool of ["web_search", "web_fetch"]) {
  assert.ok(readFileSync("/tmp/vibe-assist-deny/config.toml", "utf8").includes(`[tools.${tool}]\npermission = "never"`), tool);
}

// unit: prompt building and output parsing
assert.deepEqual(buildPrompt([{ role: "system", content: "S" }, { role: "user", content: "hi" }]), { system: "S", prompt: "hi" });
const multi = buildPrompt([{ role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "user", content: "c" }]);
assert.match(multi.prompt, /Conversation so far:\n\nUser: a\n\nAssistant: b/); assert.match(multi.prompt, /Latest message:\nc$/);
const entries = [{ type: "message", role: "user", content: [{ type: "text", text: "q" }] },
  { type: "message", role: "assistant", content: [{ type: "text", text: "one " }] }, { type: "tool_call" },
  { type: "message", role: "assistant", content: [{ type: "text", text: "two" }] }];
assert.equal(parseOutput(JSON.stringify(entries)), "one two");
console.log("unit ok");

const extra = `active_model = "mock"
[[providers]]
name = "mockp"
api_base = "http://127.0.0.1:9099/v1"
api_key_env_var = "MISTRAL_API_KEY"
backend = "generic"
[[models]]
name = "mock-model"
provider = "mockp"
alias = "mock"
`;
const KEY = "k".repeat(43);
const pairing = { owner: "o", authenticate: (h) => (h === `Bearer ${KEY}` ? "o" : null), revoke() {} };
const fakeMistral = { async models() { return [{ id: "m1", providerID: "mistral", name: "M1", tools: true }]; }, async *chat() { yield { type: "calls", calls: [] }; } };
const vibe = createVibe({ home: "/tmp/vibe-assist-test", apiKey: "x", extraConfig: extra });
const server = await startAssistHttp({ backends: { mistral: fakeMistral, vibe }, pairing, coreHost: "127.0.0.1", corePort: 18768 });
const H = { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
const base = "http://127.0.0.1:18768";
async function request(payload) {
  const res = await fetch(base + "/v1/requests", { method: "POST", headers: H, body: JSON.stringify(payload) });
  if (res.status !== 200) return { status: res.status, events: [] };
  const events = []; let buf = "";
  for await (const chunk of res.body) { buf += Buffer.from(chunk).toString(); let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l) events.push(JSON.parse(l)); } }
  return { status: 200, events };
}
const model = { providerID: "vibe", id: "default" };
const user = (t) => ({ role: "user", content: [{ type: "text", text: t }] });
const asst = (t) => ({ role: "assistant", content: [{ type: "text", text: t }] });
const lastLog = () => readFileSync("/tmp/mock.log", "utf8").trim().split("\n").map((l) => JSON.parse(l));
const content = (m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content));

const info = await (await fetch(base + "/v1/info", { headers: H })).json();
assert.deepEqual(info.models.map((m) => `${m.providerID}/${m.id}:${m.tools}`), ["mistral/m1:true", "vibe/default:false"]);
console.log("info ok: both backends listed, vibe has tools:false");

let r = await request({ system: "SYS-TEXT-XYZ", messages: [user("hello")], tools: [], model });
assert.deepEqual(r.events.map((e) => e.type), ["request", "text", "done"]); assert.equal(r.events[1].text, "Hello there");
let sent = lastLog().at(-1);
const system = sent.messages.find((m) => m.role === "system");
assert.ok(content(system).includes("SYS-TEXT-XYZ") && content(system).includes("Do not use any tools"));
assert.equal(content(sent.messages.findLast((m) => m.role === "user")), "hello");
console.log("ai-task ok: text returned through the real Vibe CLI, system prompt + no-tools note delivered");

r = await request({ system: "S", messages: [user("a"), asst("b"), user("c")], tools: [], model });
assert.equal(r.events.at(-1).type, "done");
sent = lastLog().at(-1);
assert.match(content(sent.messages.findLast((m) => m.role === "user")), /Conversation so far/);
console.log("history ok");

r = await request({ system: "S", messages: [user("x")], tools: [{ name: "t", description: "d", parameters: { type: "object" } }], model });
assert.equal(r.status, 400);
console.log("tools rejected for the vibe model ok");

assert.ok(!existsSync("/tmp/pwned"));
r = await request({ system: "S", messages: [user("do it")], tools: [], model });
assert.ok(!existsSync("/tmp/pwned"), "denied built-in shell tool must not run");
assert.equal(r.events.find((e) => e.type === "text")?.text, "ok done");
console.log("built-in tools denied ok: model tried bash, nothing executed, final text still delivered");

const broken = createVibe({ home: "/tmp/vibe-assist-test2", apiKey: "x", binary: "/bin/false" });
await server.close();
const server2 = await startAssistHttp({ backends: { vibe: broken }, pairing, coreHost: "127.0.0.1", corePort: 18769 });
const logged = [];
const consoleError = console.error;
console.error = (line) => logged.push(line);
const res = await fetch("http://127.0.0.1:18769/v1/requests", { method: "POST", headers: H, body: JSON.stringify({ system: "S", messages: [user("x")], tools: [], model }) });
const text = await res.text();
assert.match(text.trim().split("\n").at(-1), /"type":"error"/);
await server2.close();
console.error = consoleError;
console.log("failure ok: CLI failure ends the stream with an error event");
assert.deepEqual(logged, ["HA Viber Assist request failed: vibe_exit_1 (model vibe/default)"]);
assert.equal(failureReason(new SyntaxError('Unexpected token in "my private prompt"')), "SyntaxError");
assert.equal(failureReason(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } })), "TypeError ECONNRESET");
console.log("log ok: the cause is logged as a code, other error messages are not");
