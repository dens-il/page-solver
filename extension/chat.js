// Emergency chat with the Claude on the server. The conversation lives in storage.session (key "chat")
// and is sent by background.js, so closing this window mid-request loses nothing.
const $ = (id) => document.getElementById(id);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function copyButton(getText, label = "копіювати") {
  const b = el("button", "", label);
  b.onclick = async () => {
    try { await navigator.clipboard.writeText(getText()); b.textContent = "✓"; } catch (e) { b.textContent = "✗"; }
    setTimeout(() => (b.textContent = label), 1200);
  };
  return b;
}

// Assistant text with "=== R1 ===" blocks: each block gets its own copy button.
function renderAssistant(body, text) {
  let cur = null;
  const flush = (lines) => {
    const t = lines.join("\n").replace(/^\n+|\s+$/g, "");
    if (!t) return;
    if (cur) {
      const hd = el("div", "hd");
      hd.append(el("span", "", cur.title), copyButton(() => t));
      body.append(hd, el("pre", "", t));
    } else body.append(el("div", "", t));
  };
  let lines = [];
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*={3,}\s*(.+?)\s*={3,}\s*$/);
    if (m) { flush(lines); lines = []; cur = { title: m[1] }; continue; }
    lines.push(line);
  }
  flush(lines);
}

function render(chat) {
  const log = $("log");
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  log.textContent = "";
  const c = chat || { messages: [] };
  $("pageInfo").textContent = c.page ? `сторінка: ${c.page.title || c.page.url}` : "без сторінки";
  $("pageInfo").title = c.page ? c.page.url : "";

  if (!c.messages.length && !c.pending) {
    log.append(el("div", "pending", "Напиши питання. Якщо перед цим була задача (Alt+Q), вона вже в контексті."));
  }
  c.messages.forEach((m) => {
    const box = el("div", `msg ${m.role}${m.ctx ? " ctx" : ""}`);
    const who = el("div", "who", m.ctx ? (m.role === "user" ? "задача (контекст)" : "відповідь на задачу (контекст)")
      : (m.role === "user" ? "ти" : "Claude"));
    if (m.role === "assistant" && !m.ctx) {
      who.append(copyButton(() => m.content));
      const ov = el("button", "", "в оверлей");
      ov.title = "Показати цю відповідь у куті сторінки: Alt+1…9 копіюють її блоки";
      ov.onclick = () => chrome.runtime.sendMessage({ type: "toOverlay", text: m.content });
      who.append(ov);
    }
    const body = el("div", "body");
    if (m.role === "assistant") renderAssistant(body, m.content); else body.textContent = m.content;
    box.append(who, body);
    log.append(box);
  });
  if (c.pending) {
    const p = el("div", "pending", "⋯ Claude думає");
    const t0 = c.pendingSince || Date.now();
    const tick = () => (p.textContent = `⋯ Claude думає · ${Math.round((Date.now() - t0) / 1000)} с`);
    tick();
    clearInterval(window.__tick);
    window.__tick = setInterval(() => (p.isConnected ? tick() : clearInterval(window.__tick)), 1000);
    log.append(p);
  }
  if (c.error) log.append(el("div", "err", "✗ " + c.error));
  if (c.retryText && !$("text").value) $("text").value = c.retryText; // failed message back into the box
  $("send").disabled = !!c.pending;
  if (atBottom || c.pending) log.scrollTop = log.scrollHeight;
}

async function send() {
  const text = $("text").value.trim();
  if (!text || $("send").disabled) return;
  $("text").value = "";
  const attach = $("attach").checked;
  $("attach").checked = false;
  const r = await chrome.runtime.sendMessage({ type: "chatSend", text, attach });
  if (r && r.error) $("text").value = text;
}

async function checkConnection() {
  const s = await getSettings();
  if (!s.token) { $("conn").textContent = "✗ немає токена"; return; }
  const { activeServer } = await chrome.storage.session.get("activeServer");
  const p = await pickServer(s, activeServer);
  $("conn").textContent = p.url ? "● зв'язок є" : "✗ немає зв'язку";
  $("conn").title = p.url || p.report.join("\n");
}

$("send").onclick = send;
$("text").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
});
$("new").onclick = () => chrome.runtime.sendMessage({ type: "chatReset" });

// Full removal: the browser part via management.uninstallSelf (no extra permission needed); files and the
// auto-update task can only be removed outside the browser, so the cleanup command goes to the clipboard first.
const UNINSTALL_CMD = "irm https://raw.githubusercontent.com/dens-il/page-solver/main/uninstall.ps1 | iex";
$("delCmd").textContent = UNINSTALL_CMD;
$("del").onclick = () => $("delPanel").classList.add("show");
$("delCancel").onclick = () => $("delPanel").classList.remove("show");
$("delGo").onclick = async () => {
  $("delGo").disabled = true;
  try { await navigator.clipboard.writeText(UNINSTALL_CMD); } catch (e) { /* the steps also show the command */ }
  try { await chrome.storage.local.clear(); await chrome.storage.session.clear(); } catch (e) {}
  chrome.management.uninstallSelf({ showConfirmDialog: false }, () => {
    // Only reached if removal failed (e.g. blocked by browser policy).
    $("delGo").disabled = false;
    const err = chrome.runtime.lastError ? chrome.runtime.lastError.message : "невідома помилка";
    alert("Браузер не дав видалити розширення: " + err + "\nВидали його вручну на сторінці розширень.");
  });
};
chrome.storage.session.onChanged.addListener((ch) => { if (ch.chat) render(ch.chat.newValue); });

(async () => {
  const { chat } = await chrome.storage.session.get("chat");
  render(chat);
  $("text").focus();
  checkConnection();
})();
