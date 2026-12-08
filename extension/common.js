// Shared by background (importScripts), popup and options (<script>).
// One answer for the whole browser: it follows the user to every tab until cleared.
const STATE_KEY = "answerState";
// The server address is built in: the user only enters the token.
const SERVER_URL = "https://denys.tail13e9fa.ts.net";
const DEFAULTS = {
  serverOverride: "",   // optional, from "Додатково" in the options; empty = SERVER_URL
  token: "",
  defaultPrompt: "Розв'яжи задачу на цій сторінці. Дай готову відповідь.",
  opacity: 0.22,        // passive overlay opacity, 0..1
  fontSize: 13,         // px
  color: "#7f7f7f",     // text colour in passive mode
  corner: "bottom-right",
  maxWidth: 420         // px
};

// Addresses to try: the optional override (one or more, space/comma/newline separated) or the built-in one.
function serverList(s) {
  const own = String(s.serverOverride || "").split(/[\s,]+/).map((u) => u.trim().replace(/\/+$/, "")).filter(Boolean);
  return own.length ? own : [SERVER_URL];
}

// Pasted token: drop spaces, quotes and a leading "Bearer".
function cleanToken(t) {
  return String(t || "").replace(/^\s*bearer\s+/i, "").replace(/["'\s]/g, "");
}

// Returns the first address that answers /health within timeoutMs, trying the last working one first.
// 8 s: the first TLS handshake over a phone hotspot can take a few seconds.
async function pickServer(s, preferred, timeoutMs = 8000) {
  const list = serverList(s);
  const order = preferred && list.includes(preferred) ? [preferred, ...list.filter((u) => u !== preferred)] : list;
  const report = [];
  for (const url of order) {
    try {
      const r = await fetch(url + "/health", {
        headers: { Authorization: `Bearer ${s.token}` },
        signal: AbortSignal.timeout(timeoutMs)
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) return { url, info: d, report };
      report.push(r.status === 401 ? "сервер працює, але токен невірний" : `${url}: ${r.status} ${d.error || ""}`.trim());
    } catch (e) {
      report.push(`${url}: ${e.name === "TimeoutError" ? "немає відповіді" : e.message}`);
    }
  }
  return { url: null, report };
}

async function getSettings() {
  const s = await chrome.storage.local.get(Object.keys(DEFAULTS));
  return { ...DEFAULTS, ...s };
}
