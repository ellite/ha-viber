import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { acquireStateLock } from "../ha-mcp-server/lib/ha-facing-auth.js";
import { openAssistPairing } from "./assist-pairing.js";
import { startAssistHttp } from "./assist-http.js";
import { createAssistBootstrap, createAssistDiscovery, runAssistDiscovery } from "./assist-discovery.js";
import { createAssistRestartNotification, runAssistRestartNotification } from "./assist-notification.js";
import { createMistral } from "./mistral.js";
import { createVibe, pruneOld } from "./vibe.js";

export async function launchAssist({ stateDirectory = "/data/ha-assist", supervisorToken, backends, hostname, installation }) {
  const unlock = await acquireStateLock(stateDirectory);
  try {
    const pairing = openAssistPairing(stateDirectory);
    let discovery;
    const bootstrap = createAssistBootstrap(pairing, { onChange: () => discovery?.refresh() });
    discovery = createAssistDiscovery({ token: supervisorToken, directory: stateDirectory, hostname, bootstrap });
    const notification = createAssistRestartNotification({ token: supervisorToken, directory: stateDirectory, hostname, installation });
    try { await notification?.notify(); }
    catch { console.error("HA Viber Assist restart notification pending; retrying when Home Assistant is available"); }
    const service = await startAssistHttp({ backends, pairing, bootstrap, discovery });
    const stopSignal = new AbortController();
    const publishing = runAssistDiscovery(discovery, { signal: stopSignal.signal });
    const notifying = runAssistRestartNotification(notification, { signal: stopSignal.signal });
    let stopping = false;
    const stop = () => {
      if (stopping) return;
      stopping = true;
      const deadline = setTimeout(() => process.exit(1), 10000).unref();
      void (async () => {
        stopSignal.abort();
        try { await Promise.all([publishing, notifying]); } finally { await service.close(); await unlock(); }
      })().then(() => { clearTimeout(deadline); process.exit(0); }, () => process.exit(1));
    };
    process.on("SIGTERM", stop); process.on("SIGINT", stop);
    return service;
  } catch (error) { await unlock(); throw error; }
}

async function main() {
  const token = process.env.SUPERVISOR_TOKEN;
  if (process.argv[2] === "--withdraw") {
    const unlock = await acquireStateLock("/data/ha-assist");
    try { await runAssistDiscovery(createAssistDiscovery({ token }), { withdraw: true }); }
    finally { await unlock(); }
    return;
  }
  if (!token) throw new Error("Supervisor unavailable");
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) throw new Error("MISTRAL_API_KEY missing");
  const response = await fetch("http://supervisor/addons/self/info", { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) });
  const info = await response.json();
  const hostname = info.data?.hostname;
  if (!response.ok || typeof hostname !== "string" || !/^[A-Za-z0-9-]{1,253}$/.test(hostname)) throw new Error("App identity unavailable");
  const installation = JSON.parse(readFileSync("/run/ha-assist-install.json", "utf8"));
  const mistral = createMistral({ apiKey, webSearch: process.env.ASSIST_WEB_SEARCH === "true" });
  await mistral.models(); // fail fast (and visibly) on a bad key
  // "vibe/default" runs through the real Vibe CLI (Vibe credits) for AI Tasks; "mistral/*" uses the API directly.
  const vibe = createVibe({ apiKey, model: process.env.ASSIST_VIBE_MODEL || undefined });
  pruneOld("/data/vibe-assist/logs/session", 24 * 3600 * 1000);
  await launchAssist({ hostname, installation, supervisorToken: token, backends: { mistral, vibe } });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(`HA Viber Assist unavailable: ${error.message}; retrying under supervision`); process.exitCode = 1; });
}
