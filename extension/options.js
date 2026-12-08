const FIELDS = ["serverOverride", "token", "defaultPrompt", "opacity", "fontSize", "color", "corner", "maxWidth"];
const NUMERIC = ["opacity", "fontSize", "maxWidth"];
const $ = (id) => document.getElementById(id);

async function load() {
  const s = await getSettings();
  for (const f of FIELDS) $(f).value = s[f];
  $("opacityVal").textContent = s.opacity;
  if (!s.token) $("token").focus();
}

function collect() {
  const out = {};
  for (const f of FIELDS) {
    let v = $(f).value;
    if (NUMERIC.includes(f)) v = Number.isFinite(Number(v)) && v !== "" ? Number(v) : DEFAULTS[f];
    if (f === "serverOverride") v = String(v).trim();
    if (f === "token") v = cleanToken(v);
    out[f] = v;
  }
  return out;
}

function say(text, ok = true) {
  $("msg").textContent = text;
  $("msg").style.color = ok ? "#2e7d32" : "#b00020";
}

$("opacity").oninput = () => ($("opacityVal").textContent = $("opacity").value);

$("save").onclick = async () => {
  await chrome.storage.local.set(collect());
  say("Збережено");
};

async function connect() {
  const s = collect();
  $("token").value = s.token;
  await chrome.storage.local.set(s);
  if (!s.token) return say("Встав токен у поле вище.", false);
  say("Перевіряю зв'язок…");
  const p = await pickServer(s);
  if (p.url) {
    await chrome.storage.session.set({ activeServer: p.url });
    say("✓ Готово, зв'язок є. Можна закрити цю вкладку.\nAlt+Q — розв'язати сторінку, Alt+A — показати/сховати відповідь.");
  } else {
    say("✗ " + p.report.join("\n") +
      "\nЯкщо «немає відповіді» — перевір інтернет на цьому ПК (відкрий будь-який сайт) і натисни ще раз.", false);
  }
}

$("connect").onclick = connect;
$("token").addEventListener("keydown", (e) => { if (e.key === "Enter") connect(); });

load();
