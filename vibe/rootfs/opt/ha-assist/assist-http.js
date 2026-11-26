import { createServer } from "node:http";
import { createAssistService, assistJson, AssistError, readAssistJson } from "./assist-service.js";

const requireValue = (value, status, code) => { if (!value) throw new AssistError(status, code); };

// Home Assistant reaches this over the internal Supervisor network (port 8768, not published).
export async function startAssistHttp({ backends, pairing, bootstrap, discovery, coreHost = "0.0.0.0", corePort = 8768 }) {
  const service = createAssistService({ backends, authenticate: (header) => pairing.authenticate(header),
    revokePairing: (owner) => { if (pairing.owner === owner) { pairing.revoke(); bootstrap?.invalidate(); } } });
  let pairingBusy = false;
  async function handleCore(req, res) {
    if (req.url !== "/v1/onboarding" || !bootstrap) return service.handle(req, res);
    try {
      requireValue(!req.headers.origin && req.rawHeaders.filter((name, i) => i % 2 === 0 && name.toLowerCase() === "authorization").length === 1, 403, "untrusted_onboarding");
      try { bootstrap.authorize(req.headers.authorization); } catch { throw new AssistError(401, "bootstrap_expired"); }
      requireValue(["GET", "POST"].includes(req.method), 405, "method_not_allowed");
      if (req.method === "GET") return assistJson(res, 200, await service.info());
      requireValue(!pairingBusy, 409, "pairing_busy");
      pairingBusy = true;
      try {
        const body = await readAssistJson(req, 1024);
        requireValue(body && Object.keys(body).length === 1 && typeof body.key === "string" && /^[A-Za-z0-9_-]{43}$/.test(body.key), 400, "invalid_pairing_key");
        const old = pairing.owner;
        try { bootstrap.pair(req.headers.authorization, body.key); } catch { throw new AssistError(409, "pairing_conflict"); }
        if (old && old !== pairing.owner) await service.revoke(old);
        return assistJson(res, 200, { paired: true });
      } finally { pairingBusy = false; }
    } catch (error) {
      if (!res.headersSent) assistJson(res, error instanceof AssistError ? error.status : 503, { error: error instanceof AssistError ? error.message : "unavailable" });
      else res.destroy();
    }
  }
  const core = createServer({ requestTimeout: 20000, headersTimeout: 10000, maxHeaderSize: 16384 }, (req, res) => { void handleCore(req, res); });
  // Streaming responses outlive requestTimeout only on the response side; allow long model turns.
  core.requestTimeout = 0; core.headersTimeout = 10000;
  core.maxConnections = 48;
  await new Promise((resolve, reject) => { core.once("error", reject); core.listen(corePort, coreHost, () => { core.removeListener("error", reject); resolve(); }); });
  return { core, async close() { bootstrap?.invalidate(); try { await service.close(); } finally { core.close(); core.closeAllConnections(); } } };
}
