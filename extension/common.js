// Shared by background (importScripts), popup and options (<script>).
// One answer for the whole browser: it follows the user to every tab until cleared.
const STATE_KEY = "answerState";
const DEFAULTS = {
  serverUrl: "http://localhost:8787",
  token: "",
  defaultPrompt: "Розв'яжи задачу на цій сторінці. Дай готову відповідь.",
  opacity: 0.22,        // passive overlay opacity, 0..1
  fontSize: 13,         // px
  color: "#7f7f7f",     // text colour in passive mode
  corner: "bottom-right",
  maxWidth: 420         // px
};

// serverUrl may hold several addresses (one per line or comma-separated): home LAN first, Tailscale second.
function serverList(s) {
  return String(s.serverUrl || "").split(/[\s,]+/).map((u) => u.trim().replace(/\/+$/, "")).filter(Boolean);
}

// Returns the first address that answers /health within timeoutMs, trying the last working one first.
async function pickServer(s, preferred, timeoutMs = 3000) {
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
      report.push(`${url}: ${r.status} ${d.error || ""}`.trim());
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
