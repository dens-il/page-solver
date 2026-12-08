importScripts("common.js");

// ---------- functions injected into the page (must be self-contained) ----------

function extractPage() {
  const ID = "__page_solver_overlay__";
  const host = document.getElementById(ID);
  const parent = host && host.parentNode;
  if (host) host.remove(); // keep our own answer out of the page text

  const fields = [];
  document.querySelectorAll("input, textarea, select").forEach((el) => {
    if (fields.length >= 300) return;
    const type = (el.type || "").toLowerCase();
    if (["password", "hidden", "submit", "button", "reset", "image", "file"].includes(type)) return;
    let label =
      (el.labels && el.labels[0] && el.labels[0].innerText.trim()) ||
      el.getAttribute("aria-label") || el.placeholder || el.name || el.id || "";
    // Context: the nearest block around the field (e.g. "S1 – Switch  konzolový port").
    const box = el.closest("td, li, fieldset, section, div");
    const ctx = box ? box.innerText.replace(/\s+/g, " ").trim().slice(0, 120) : "";
    if (ctx && !ctx.startsWith(label)) label = `${ctx} | ${label}`;
    let value;
    if (type === "checkbox" || type === "radio") value = (el.checked ? "[x] " : "[ ] ") + (el.value || "");
    else if (el.tagName === "SELECT") value = el.selectedOptions[0] ? el.selectedOptions[0].text : "";
    else value = el.value || "";
    if (!label && !value) return;
    fields.push({ label: label.slice(0, 240), value: String(value).slice(0, 2000) });
  });

  const result = {
    url: location.href,
    title: document.title,
    selection: String(window.getSelection() || ""),
    text: document.body ? document.body.innerText : "",
    fields,
    isTop: window === window.top
  };
  if (host && parent) parent.appendChild(host);
  return result;
}

// Draws the answer in a corner. Modes: passive (click-through), selectable (Alt+S: same opacity,
// but mouse selection / scroll / copy buttons work), interactive (Alt+X: opaque readable panel).
function renderOverlay(state, s) {
  const ID = "__page_solver_overlay__";
  let host = document.getElementById(ID);
  if (state === null) { if (host) host.remove(); window.__psAnswer = null; return; }
  if (!host) {
    host = document.createElement("div");
    host.id = ID;
    host.attachShadow({ mode: "open" });
    document.documentElement.appendChild(host);
  }
  const root = host.shadowRoot;
  const oldBox = root.querySelector(".box");
  const scrollTop = oldBox ? oldBox.scrollTop : 0;

  const [v, h] = (s.corner || "bottom-right").split("-");
  host.style.cssText =
    "all:initial;position:fixed;z-index:2147483647;pointer-events:none;" +
    `${v}:12px;${h}:12px;width:${s.maxWidth}px;max-width:90vw;`;

  const interactive = !!state.interactive;
  const selectable = !!state.selectable && !interactive;
  const visible = state.visible !== false;

  // Parse "=== R1 ===" headers into blocks that can be copied one by one.
  const text = state.status === "done" ? state.text || "" : "";
  const intro = [];
  const sections = [];
  let cur = null;
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*={3,}\s*(.+?)\s*={3,}\s*$/);
    if (m) { cur = { title: m[1], lines: [] }; sections.push(cur); continue; }
    (cur ? cur.lines : intro).push(line);
  }
  const blocks = sections.map((x) => ({ title: x.title, body: x.lines.join("\n").replace(/^\n+|\s+$/g, "") }));
  window.__psAnswer = state.status === "done" ? { text, blocks } : null;

  const mode = interactive
    ? "opacity:1;color:#eaeaea;background:rgba(18,18,18,.94);pointer-events:auto;user-select:text;" +
      "padding:10px 12px;border-radius:8px;box-shadow:0 4px 18px rgba(0,0,0,.35);scrollbar-width:thin;"
    : `opacity:${s.opacity};color:${s.color};background:transparent;scrollbar-width:none;` +
      (selectable ? "pointer-events:auto;user-select:text;" : "pointer-events:none;user-select:none;");

  root.innerHTML = `
    <style>
      .box{display:${visible ? "block" : "none"};font:${s.fontSize}px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;
        overflow-y:auto;max-height:${interactive ? 75 : 60}vh;${mode}}
      .box::-webkit-scrollbar{${interactive ? "width:6px" : "display:none"}}
      pre{margin:0 0 8px;font:inherit;font-family:Consolas,"Cascadia Mono",monospace;white-space:pre-wrap;word-wrap:break-word}
      .txt{white-space:pre-wrap;word-wrap:break-word;margin-bottom:6px}
      .hd{font-weight:600;margin:6px 0 2px;display:flex;gap:8px;align-items:center}
      button{font:11px system-ui,sans-serif;padding:1px 6px;cursor:pointer;border:1px solid currentColor;
        background:transparent;color:inherit;border-radius:4px;opacity:.8}
      .hint{font-size:11px;opacity:.6;margin-top:4px;user-select:none}
      .flash{font-size:11px;margin-top:4px}
      .st{font-size:11px;margin-bottom:4px;white-space:pre-wrap}
    </style>
    <div class="box"></div>`;
  const box = root.querySelector(".box");
  const add = (tag, cls, content) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (content !== undefined) el.textContent = content;
    box.appendChild(el);
    return el;
  };
  const copyBtn = (parentEl, getText) => {
    if (!(interactive || selectable)) return;
    const b = document.createElement("button");
    b.textContent = "копіювати";
    b.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(getText()); b.textContent = "✓"; }
      catch (e) { b.textContent = "✗"; }
      setTimeout(() => (b.textContent = "копіювати"), 1200);
    });
    parentEl.appendChild(b);
  };

  // Status line at the top of the box: what the request is doing right now, with a live timer.
  if (window.__psTimer) { clearInterval(window.__psTimer); window.__psTimer = null; }
  const host2 = (u) => String(u || "").replace(/^https?:\/\//, "");
  const secs = (ms) => Math.max(0, Math.round(ms / 1000));
  const st = add("div", "st");
  if (state.status === "loading") {
    const label = {
      collect: "⋯ збираю сторінку",
      connect: "⋯ підключаюсь до сервера",
      wait: `● зв'язок є (${host2(state.server)}) · обробка`
    }[state.phase] || "⋯ відправляю";
    const tick = () => { st.textContent = `${label} · ${secs(Date.now() - (state.startedAt || Date.now()))} с`; };
    tick();
    window.__psTimer = setInterval(() => {
      if (!st.isConnected) { clearInterval(window.__psTimer); window.__psTimer = null; return; }
      tick();
    }, 1000);
  } else if (state.status === "error") {
    st.textContent = "✗ помилка";
    add("div", "txt", state.text || "");
  } else if (state.status === "info") {
    st.textContent = state.text || "";
  } else {
    st.textContent = `✓ готово${state.totalMs ? ` за ${secs(state.totalMs)} с` : ""}`;
  }
  if (state.status === "done") {
    const introText = intro.join("\n").trim();
    if (introText) add("div", "txt", introText);
    blocks.forEach((b, i) => {
      const hd = add("div", "hd");
      const t = document.createElement("span");
      t.textContent = `${i < 9 ? `[${i + 1}] ` : ""}${b.title}`;
      hd.appendChild(t);
      copyBtn(hd, () => b.body);
      add("pre", "", b.body);
    });
  }
  if (interactive) {
    add("div", "hint",
      "Alt+1…9 — копіювати блок · Alt+C — усе · Alt+↑/↓ — прокрутка · Alt+X — знову прозоро · Alt+A — сховати");
  }
  if (state.flash) {
    const f = add("div", "flash", state.flash);
    setTimeout(() => f.remove(), 1500);
  }
  box.scrollTop = scrollTop;
}

// ---------- state ----------

// One state for the whole browser (STATE_KEY in common.js). tabId arguments only say where to draw;
// other tabs pick the answer up when they become active (see wiring below).

async function getState(_tabId) {
  const r = await chrome.storage.session.get(STATE_KEY);
  return r[STATE_KEY] || null;
}

async function setState(tabId, patch, { render = true, flash = "" } = {}) {
  const prev = (await getState()) || { visible: true, interactive: false, selectable: false };
  const state = { ...prev, ...patch };
  await chrome.storage.session.set({ [STATE_KEY]: state });
  if (render) {
    await paint(tabId, state, flash);
    const active = await activeTabId();
    if (active && active !== tabId) await paint(active, state, flash); // user moved on meanwhile
  }
  return state;
}

async function paintActive(tabId) {
  const st = await getState();
  if (st) await paint(tabId, st);
}

async function clearEverywhere() {
  await chrome.storage.session.remove(STATE_KEY);
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map((t) => paint(t.id, null)));
}

async function paint(tabId, state, flash = "") {
  const s = await getSettings();
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] }); // page hotkeys
    await chrome.scripting.executeScript({
      target: { tabId },
      func: renderOverlay,
      args: [state ? { ...state, flash } : null, s]
    });
  } catch (e) {
    // chrome://, Web Store and similar pages cannot be scripted; answer is still in the popup.
  }
}

// ---------- actions ----------

// Active tab of the last focused normal browser window (not the chat window or the popup).
async function activeTabId() {
  try {
    const win = await chrome.windows.getLastFocused({ windowTypes: ["normal"] });
    const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
    return tab && tab.id;
  } catch (e) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab && tab.id;
  }
}

async function collectPage(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: extractPage
  });
  const frames = results.map((r) => r.result).filter(Boolean);
  const top = frames.find((f) => f.isTop) || frames[0];
  const page = { url: top.url, title: top.title, selection: "", text: top.text, fields: [...top.fields] };
  for (const f of frames) {
    if (f.selection && !page.selection) page.selection = f.selection;
    if (f === top) continue;
    if (f.text && f.text.trim()) page.text += `\n\n--- frame: ${f.url} ---\n${f.text}`;
    page.fields.push(...f.fields);
  }
  return page;
}

async function solve(tabId, prompt) {
  const s = await getSettings();
  if (!s.token) {
    await setState(tabId, { status: "error", text: "Немає токена: відкрий налаштування розширення і встав токен." });
    chrome.runtime.openOptionsPage();
    return;
  }
  const reqId = Date.now() + Math.random();
  const startedAt = Date.now();
  await setState(tabId, { status: "loading", phase: "collect", startedAt, server: "", text: "", reqId, prompt, visible: true });
  // Progress for the status line; skipped once a newer request has replaced this one.
  const phase = async (patch) => {
    const cur = await getState();
    if (cur && cur.reqId === reqId) await setState(tabId, patch);
  };

  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  try {
    const page = await collectPage(tabId);
    await phase({ phase: "connect" });
    const { activeServer } = await chrome.storage.session.get("activeServer");
    const picked = await pickServer(s, activeServer);
    if (!picked.url) throw new Error("немає зв'язку з сервером\n" + picked.report.join("\n"));
    await chrome.storage.session.set({ activeServer: picked.url });
    await phase({ phase: "wait", server: picked.url });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 11 * 60 * 1000);
    const res = await fetch(picked.url + "/solve", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.token}` },
      body: JSON.stringify({ prompt, page }),
      signal: ctrl.signal
    }).finally(() => clearTimeout(timer));
    const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    const cur = await getState(tabId);
    if (!cur || cur.reqId !== reqId) return; // a newer request replaced this one
    if (res.status === 401) throw new Error("сервер не прийняв токен: перевір його в налаштуваннях");
    if (!res.ok || data.error) throw new Error(data.error || `HTTP ${res.status}`);
    await setState(tabId, { status: "done", text: data.answer, ms: data.ms, totalMs: Date.now() - startedAt });
    await chrome.storage.session.set({ lastAnswer: data.answer, lastSolve: { prompt, answer: data.answer, page } });
  } catch (e) {
    const cur = await getState(tabId);
    if (cur && cur.reqId === reqId) {
      const msg = e.name === "AbortError" ? "сервер не відповів за 11 хв"
        : e instanceof TypeError ? "зв'язок із сервером обірвався: " + e.message : e.message;
      await setState(tabId, { status: "error", text: msg });
    }
  } finally {
    clearInterval(keepAlive);
  }
}

// ---------- emergency chat (chat.html) ----------

async function getChat() {
  return (await chrome.storage.session.get("chat")).chat || null;
}

async function setChat(chat) {
  await chrome.storage.session.set({ chat });
}

// A fresh conversation starts with the last solved task as context, so follow-up questions just work.
async function freshChat() {
  const { lastSolve } = await chrome.storage.session.get("lastSolve");
  const chat = { id: Date.now() + Math.random(), messages: [], page: null, pending: false, error: "" };
  if (lastSolve) {
    chat.page = lastSolve.page;
    chat.messages.push({ role: "user", content: lastSolve.prompt, ctx: true },
                       { role: "assistant", content: lastSolve.answer, ctx: true });
  }
  return chat;
}

async function openChat() {
  const chat = await getChat();
  // Nothing asked yet: refresh the context to the latest solved task.
  if (!chat || (!chat.pending && !chat.messages.some((m) => !m.ctx))) await setChat(await freshChat());
  const { chatWin } = await chrome.storage.session.get("chatWin");
  if (chatWin) {
    try { await chrome.windows.update(chatWin, { focused: true }); return; } catch (e) { /* closed */ }
  }
  const w = await chrome.windows.create({ url: "chat.html", type: "popup", width: 480, height: 720, focused: true });
  await chrome.storage.session.set({ chatWin: w.id });
}

async function chatSend(text, attach) {
  let chat = (await getChat()) || (await freshChat());
  if (chat.pending) return { error: "busy" };
  if (attach) {
    const tabId = await activeTabId();
    try { if (tabId) chat.page = await collectPage(tabId); } catch (e) { /* page cannot be read */ }
  }
  const id = chat.id;
  chat.messages.push({ role: "user", content: text });
  Object.assign(chat, { pending: true, pendingSince: Date.now(), error: "", retryText: "" });
  await setChat(chat);

  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  let answer = "", error = "";
  try {
    const s = await getSettings();
    if (!s.token) throw new Error("немає токена в налаштуваннях");
    const { activeServer } = await chrome.storage.session.get("activeServer");
    const picked = await pickServer(s, activeServer);
    if (!picked.url) throw new Error("немає зв'язку з сервером\n" + picked.report.join("\n"));
    await chrome.storage.session.set({ activeServer: picked.url });
    const res = await fetch(picked.url + "/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.token}` },
      body: JSON.stringify({ messages: chat.messages.map(({ role, content }) => ({ role, content })), page: chat.page }),
      signal: AbortSignal.timeout(11 * 60 * 1000)
    });
    const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    if (res.status === 401) throw new Error("сервер не прийняв токен: перевір його в налаштуваннях");
    if (!res.ok || data.error) throw new Error(data.error || `HTTP ${res.status}`);
    answer = data.answer;
  } catch (e) {
    error = e.name === "TimeoutError" ? "сервер не відповів за 11 хв"
      : e instanceof TypeError ? "зв'язок із сервером обірвався: " + e.message : e.message;
  } finally {
    clearInterval(keepAlive);
  }
  chat = await getChat();
  if (!chat || chat.id !== id) return { ok: false }; // conversation was reset meanwhile
  if (answer) chat.messages.push({ role: "assistant", content: answer });
  else { chat.messages.pop(); chat.error = error; chat.retryText = text; } // keep user/assistant alternation
  chat.pending = false;
  await setChat(chat);
  return { ok: !!answer };
}

async function checkConnection(tabId) {
  const s = await getSettings();
  const infoId = Date.now() + Math.random();
  await setState(tabId, { status: "info", infoId, text: "⋯ перевіряю зв'язок із сервером", visible: true });
  const { activeServer } = await chrome.storage.session.get("activeServer");
  const picked = s.token ? await pickServer(s, activeServer) : { url: "", report: ["немає токена в налаштуваннях"] };
  if (picked.url) await chrome.storage.session.set({ activeServer: picked.url });
  const text = picked.url
    ? `● зв'язок є: ${picked.url.replace(/^https?:\/\//, "")}${picked.info && picked.info.backend ? ` (${picked.info.backend})` : ""}`
    : "✗ немає зв'язку з сервером\n" + picked.report.join("\n");
  const cur = await getState();
  if (!cur || cur.infoId !== infoId) return; // a solve started meanwhile
  await setState(tabId, { text });
  setTimeout(async () => {
    const now = await getState();
    if (now && now.infoId === infoId && now.status === "info") await clearEverywhere();
  }, picked.url ? 5000 : 10000);
}

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: ["CLIPBOARD"],
    justification: "Copy the answer to the clipboard from a keyboard shortcut"
  });
}

async function copyViaOffscreen(text) {
  await ensureOffscreen();
  return chrome.runtime.sendMessage({ target: "offscreen", type: "copy", text });
}

async function copyAnswer(tabId) {
  const st = await getState(tabId);
  const text = (st && st.status === "done" && st.text) || (await chrome.storage.session.get("lastAnswer")).lastAnswer;
  if (!text) return;
  const ok = await copyViaOffscreen(text);
  if (st) await paint(tabId, st, ok ? "✓ скопійовано все" : "не вдалося скопіювати");
}

async function changeOpacity(tabId, delta) {
  const s = await getSettings();
  const opacity = Math.min(1, Math.max(0, Math.round((s.opacity + delta) * 100) / 100));
  await chrome.storage.local.set({ opacity });
  if (await getState(tabId)) await setState(tabId, { visible: true }, { flash: `прозорість ${opacity}` });
}

// ---------- wiring ----------

chrome.commands.onCommand.addListener(async (command) => {
  const tabId = await activeTabId();
  if (!tabId) return;
  if (command === "solve") {
    const s = await getSettings();
    return solve(tabId, s.defaultPrompt);
  }
  const st = await getState(tabId);
  if (command === "toggle-overlay") {
    // No answer yet: Alt+A checks the connection instead and shows it for a few seconds.
    if (!st || st.status === "info") return checkConnection(tabId);
    return setState(tabId, { visible: !st.visible });
  }
  if (command === "toggle-interactive" && st) return setState(tabId, { interactive: !st.interactive, visible: true });
  if (command === "copy-answer") return copyAnswer(tabId);
  if (command === "open-chat") return openChat();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.target === "offscreen") return; // handled by offscreen.js
  const fromTab = sender.tab && sender.tab.id;
  (async () => {
    if (msg.type === "solve") { solve(msg.tabId, msg.prompt); return { started: true }; }
    if (msg.type === "set") return setState(msg.tabId, msg.patch);
    if (msg.type === "clear") {
      await clearEverywhere();
      return { ok: true };
    }
    // From content.js (page hotkeys)
    if (msg.type === "opacity" && fromTab) return changeOpacity(fromTab, msg.delta);
    if (msg.type === "selectable" && fromTab) {
      const st = await getState(fromTab);
      if (!st) return;
      const on = !st.selectable;
      return setState(fromTab, { selectable: on, interactive: false, visible: true },
        { flash: on ? "виділення: увімк." : "виділення: вимк." });
    }
    if (msg.type === "copyText") return { ok: await copyViaOffscreen(msg.text) };
    if (msg.type === "openChat") { await openChat(); return { ok: true }; }
    if (msg.type === "chatSend") return chatSend(String(msg.text || ""), !!msg.attach);
    if (msg.type === "chatReset") { await setChat(await freshChat()); return { ok: true }; }
    if (msg.type === "toOverlay") {
      const tabId = await activeTabId();
      if (!tabId) return { ok: false };
      await setState(tabId, { status: "done", text: String(msg.text || ""), totalMs: 0, visible: true, reqId: 0 },
        { flash: "відповідь із чату" });
      await chrome.storage.session.set({ lastAnswer: String(msg.text || "") });
      return { ok: true };
    }
    if (msg.type === "flash" && fromTab) {
      const st = await getState(fromTab);
      if (st) await paint(fromTab, st, msg.text);
      return { ok: true };
    }
  })().then(sendResponse, (e) => sendResponse({ error: e.message }));
  return true;
});

// The answer follows the user: draw it in the tab they switch to, in a newly focused window,
// and again after a page reloads or navigates (a new document has no overlay).
chrome.tabs.onActivated.addListener(({ tabId }) => paintActive(tabId));

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  if (tab) await paintActive(tab.id);
});

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status === "complete" && tab.active) await paintActive(tabId);
});

// ---------- self-update ----------
// install.ps1 keeps the extension folder in sync with GitHub (git pull). Chrome does not reload unpacked
// extensions by itself, so once a minute we compare the version on disk with the running one and reload.
// storage.session is wiped by a reload: the answer and the chat are carried over through storage.local.

const CARRY_KEYS = ["answerState", "chat", "lastSolve", "lastAnswer", "activeServer"];

async function checkForUpdate() {
  try {
    const res = await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" });
    const onDisk = (await res.json()).version;
    const running = chrome.runtime.getManifest().version;
    if (!onDisk || onDisk === running) return;
    const st = await getState();
    const chat = await getChat();
    if ((st && st.status === "loading") || (chat && chat.pending)) return; // let the running request finish
    const keep = await chrome.storage.session.get(CARRY_KEYS);
    await chrome.storage.local.set({ carry: { keep, at: Date.now() } });
    chrome.runtime.reload();
  } catch (e) {
    // manifest half-written during git pull, etc.: try again next minute
  }
}

async function restoreCarry() {
  const { carry } = await chrome.storage.local.get("carry");
  if (!carry) return;
  await chrome.storage.local.remove("carry");
  if (Date.now() - carry.at > 10 * 60 * 1000) return;
  await chrome.storage.session.set(carry.keep);
  const tabId = await activeTabId();
  const st = carry.keep[STATE_KEY];
  if (tabId && st) await paint(tabId, st, `оновлено до v${chrome.runtime.getManifest().version}`);
}

// First install (or an update on a PC that never got a token): open the options page with the token field.
chrome.runtime.onInstalled.addListener(async () => {
  const { token } = await chrome.storage.local.get("token");
  if (!token) chrome.runtime.openOptionsPage();
});

chrome.alarms.onAlarm.addListener((a) => { if (a.name === "update-check") checkForUpdate(); });
chrome.alarms.get("update-check").then((a) => {
  if (!a) chrome.alarms.create("update-check", { periodInMinutes: 1 });
});
restoreCarry();
