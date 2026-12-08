let tabId;
const $ = (id) => document.getElementById(id);

function show(state) {
  const st = $("status"), ans = $("answer");
  st.className = "";
  if (!state) { st.textContent = ""; ans.style.display = "none"; return; }
  if (state.status === "loading") {
    const phase = { collect: "збираю сторінку", connect: "підключаюсь до сервера", wait: "зв'язок є, Claude думає" }[state.phase] || "відправляю";
    st.textContent = `⏳ ${phase}… (вікно можна закрити)`;
    ans.style.display = "none";
    return;
  }
  if (state.status === "info") { st.textContent = state.text || ""; ans.style.display = "none"; return; }
  if (state.status === "error") { st.textContent = "Помилка: " + state.text; st.className = "err"; ans.style.display = "none"; return; }
  st.textContent = `Готово${state.ms ? ` за ${(state.ms / 1000).toFixed(1)} с` : ""}${state.visible === false ? " · сховано" : ""}`;
  renderAnswer(ans, state.text || "");
  ans.style.display = "block";
}

// Same "=== R1 ===" block format as the page overlay; each block gets its own copy button.
function renderAnswer(ans, text) {
  ans.textContent = "";
  ans.dataset.full = text;
  const blocks = [];
  let cur = { title: "", lines: [] };
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*={3,}\s*(.+?)\s*={3,}\s*$/);
    if (m) { blocks.push(cur); cur = { title: m[1], lines: [] }; continue; }
    cur.lines.push(line);
  }
  blocks.push(cur);
  blocks.forEach((b, i) => {
    const body = b.lines.join("\n").replace(/^\n+|\s+$/g, "");
    if (!b.title && !body) return;
    if (b.title) {
      const hd = document.createElement("div");
      hd.className = "hd";
      const t = document.createElement("span");
      t.textContent = `${i <= 9 ? `[${i}] ` : ""}${b.title}`;
      const btn = document.createElement("button");
      btn.textContent = "копіювати";
      btn.onclick = async () => {
        await navigator.clipboard.writeText(body);
        btn.textContent = "✓";
        setTimeout(() => (btn.textContent = "копіювати"), 1200);
      };
      hd.append(t, btn);
      ans.appendChild(hd);
    }
    const pre = document.createElement("pre");
    pre.textContent = body;
    ans.appendChild(pre);
  });
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab.id;
  const s = await getSettings();
  const k = STATE_KEY;
  const r = await chrome.storage.session.get(k);
  $("prompt").value = (r[k] && r[k].prompt) || s.defaultPrompt;
  show(r[k]);
  chrome.storage.session.onChanged.addListener((changes) => { if (changes[k]) show(changes[k].newValue); });
  $("prompt").focus();
  $("prompt").select();
}

$("send").onclick = () => {
  const prompt = $("prompt").value.trim();
  if (prompt) chrome.runtime.sendMessage({ type: "solve", tabId, prompt });
};
$("prompt").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.ctrlKey) $("send").click(); });
$("save").onclick = () => {
  const text = $("answer").dataset.full;
  if (!text) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text.replace(/\n/g, "\r\n")], { type: "text/plain;charset=utf-8" }));
  a.download = `solution_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.txt`;
  a.click();
};
$("copy").onclick = async () => {
  const text = $("answer").dataset.full;
  if (!text) return;
  await navigator.clipboard.writeText(text);
  $("copy").textContent = "✓";
  setTimeout(() => ($("copy").textContent = "Копіювати"), 1200);
};
$("toggle").onclick = async () => {
  const k = STATE_KEY;
  const r = await chrome.storage.session.get(k);
  if (r[k]) chrome.runtime.sendMessage({ type: "set", tabId, patch: { visible: r[k].visible === false } });
};
$("clear").onclick = () => chrome.runtime.sendMessage({ type: "clear", tabId });
$("chat").onclick = () => { chrome.runtime.sendMessage({ type: "openChat" }); window.close(); };
$("opts").onclick = (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); };

init();
