import assert from "node:assert/strict";
const A = "/opt/ha-assist/";
const { createMistral, toMistralMessages, safeId } = await import(A + "mistral.js");
const { startAssistHttp } = await import(A + "assist-http.js");

// --- A: Mistral SSE parsing with a fake fetch (split chunks, text + tool call)
const sse = (objs) => objs.map((o) => `data: ${typeof o === "string" ? o : JSON.stringify(o)}\n\n`).join("");
function fakeFetch(handler) {
  return async (url, opts) => handler(String(url), opts);
}
const streamOf = (text, split = 7) => ({ ok: true, status: 200, body: (async function* () {
  const b = Buffer.from(text); for (let i = 0; i < b.length; i += split) yield b.subarray(i, i + split); })() });
{
  let seenBody;
  const m = createMistral({ apiKey: "k", fetchImpl: fakeFetch(async (url, opts) => {
    if (url.endsWith("/models")) return { ok: true, status: 200, json: async () => ({ data: [
      { id: "mistral-small-latest", capabilities: { completion_chat: true, function_calling: true } },
      { id: "mistral-small-latest", capabilities: { completion_chat: true, function_calling: true } },
      { id: "mistral-embed", capabilities: { completion_chat: false } },
      { id: "no-tools", name: "NT", capabilities: { completion_chat: true, function_calling: false } } ] }) };
    seenBody = JSON.parse(opts.body);
    return streamOf(sse([
      { choices: [{ delta: { content: "Hel" } }] },
      { choices: [{ delta: { content: [{ type: "text", text: "lo " }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, id: "abc", function: { name: "turn_on", arguments: "{\"ent" } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: "ity\":\"light.x\"}" } }] } }] },
      "[DONE]" ]));
  }) });
  const models = await m.models();
  assert.deepEqual(models.map((x) => [x.id, x.tools]), [["mistral-small-latest", true], ["no-tools", false]]);
  const out = []; for await (const p of m.chat({ model: "mistral-small-latest", messages: [], tools: [{ name: "turn_on", description: "d", parameters: { type: "object" } }] })) out.push(p);
  assert.equal(out.filter((p) => p.type === "text").map((p) => p.text).join(""), "Hello ");
  const calls = out.at(-1).calls;
  assert.equal(calls.length, 1); assert.equal(calls[0].name, "turn_on"); assert.equal(calls[0].rawArguments, "{\"entity\":\"light.x\"}");
  assert.match(calls[0].id, /^[A-Za-z0-9]{9}$/);
  assert.equal(seenBody.tools[0].function.name, "turn_on"); assert.equal(seenBody.stream, true);
  console.log("A ok: SSE text/array content/fragmented tool call, model filter+dedupe");
}

// --- B: HA payload -> Mistral messages
{
  const msgs = toMistralMessages("SYS", [
    { role: "user", content: [{ type: "text", text: "lights?" }] },
    { role: "assistant", content: [{ type: "tool-call", id: "01JABCDEFGHJKMNPQRSTVWXYZ0", name: "get_state", input: { a: 1 } }] },
    { role: "tool", content: [{ type: "tool-result", id: "01JABCDEFGHJKMNPQRSTVWXYZ0", name: "get_state", result: { type: "json", value: { on: true } } }] } ]);
  assert.equal(msgs[0].role, "system");
  assert.equal(msgs[2].tool_calls[0].function.arguments, "{\"a\":1}");
  assert.equal(msgs[2].tool_calls[0].id, msgs[3].tool_call_id); assert.match(msgs[3].tool_call_id, /^[A-Za-z0-9]{9}$/);
  assert.equal(msgs[3].content, "{\"on\":true}");
  assert.equal(safeId("abcdefghi"), "abcdefghi");
  console.log("B ok: message + tool id conversion");
}

// --- C: full protocol through the HTTP front end with a scripted model
{
  const KEY = "k".repeat(43);
  const pairing = { owner: "owner1", authenticate: (h) => (h === `Bearer ${KEY}` ? "owner1" : null), revoke() {} };
  const calls = [];
  const mistral = {
    async models() { return [{ id: "m1", providerID: "mistral", name: "M1", tools: true }]; },
    async *chat({ messages, tools }) {
      calls.push(JSON.parse(JSON.stringify(messages)));
      if (calls.length === 1) { yield { type: "text", text: "Checking. " }; yield { type: "calls", calls: [
        { id: "call00001", name: "get_state", rawArguments: "{\"entity_id\":\"light.k\"}" },
        { id: "call00002", name: "not_offered", rawArguments: "{}" } ] }; }
      else { yield { type: "text", text: "It is on." }; yield { type: "calls", calls: [] }; }
    } };
  const server = await startAssistHttp({ backends: { mistral }, pairing, coreHost: "127.0.0.1", corePort: 18768 });
  const H = { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
  const base = "http://127.0.0.1:18768";
  assert.equal((await fetch(base + "/v1/info")).status, 401);
  const info = await (await fetch(base + "/v1/info", { headers: H })).json();
  assert.equal(info.version, 1); assert.equal(info.models[0].providerID, "mistral");
  const bad = await fetch(base + "/v1/requests", { method: "POST", headers: H, body: JSON.stringify({ system: "", messages: [], tools: [], model: { providerID: "mistral", id: "nope" }}) });
  assert.equal(bad.status, 400);
  const res = await fetch(base + "/v1/requests", { method: "POST", headers: H, body: JSON.stringify({
    system: "S", messages: [{ role: "user", content: [{ type: "text", text: "is k on?" }] }],
    tools: [{ name: "get_state", description: "d", parameters: { type: "object" } }], model: { providerID: "mistral", id: "m1" } }) });
  assert.equal(res.status, 200);
  const events = []; let buf = ""; let rid;
  for await (const chunk of res.body) {
    buf += Buffer.from(chunk).toString();
    let i; while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line) continue;
      const ev = JSON.parse(line); events.push(ev);
      if (ev.type === "request") rid = ev.id;
      if (ev.type === "tool_call") { // HA executes the tool, then posts the result while the stream stays open
        const r = await fetch(`${base}/v1/requests/${rid}/results`, { method: "POST", headers: H,
          body: JSON.stringify({ callID: ev.id, result: { data: { state: "on" }, error: null } }) });
        assert.equal(r.status, 200);
      }
    }
  }
  assert.deepEqual(events.map((e) => e.type), ["request", "text", "tool_call", "text", "done"]);
  assert.equal(events[2].name, "get_state"); assert.deepEqual(events[2].arguments, { entity_id: "light.k" });
  const second = calls[1];
  const toolMsgs = second.filter((m) => m.role === "tool");
  assert.equal(toolMsgs.length, 2);
  assert.equal(toolMsgs[0].content, "{\"state\":\"on\"}");
  assert.match(toolMsgs[1].content, /Unknown tool/);                  // un-offered tool never reached HA
  assert.equal(second.at(-3).role, "assistant");
  assert.equal((await fetch(`${base}/v1/requests/${rid}/results`, { method: "POST", headers: H, body: "{}" })).status, 404); // finished request is gone
  await server.close();
  console.log("C ok: info/auth/validation, streamed tool round-trip, rejected tool, cleanup");
}
