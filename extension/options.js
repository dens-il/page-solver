const FIELDS = ["serverUrl", "token", "defaultPrompt", "opacity", "fontSize", "color", "corner", "maxWidth"];
const NUMERIC = ["opacity", "fontSize", "maxWidth"];
const $ = (id) => document.getElementById(id);

async function load() {
  const s = await getSettings();
  for (const f of FIELDS) $(f).value = s[f];
  $("opacityVal").textContent = s.opacity;
}

function collect() {
  const out = {};
  for (const f of FIELDS) {
    let v = $(f).value;
    if (NUMERIC.includes(f)) v = Number.isFinite(Number(v)) && v !== "" ? Number(v) : DEFAULTS[f];
    if (f === "serverUrl") v = serverList({ serverUrl: v }).join("\n");
    if (f === "token") v = v.trim();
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

$("test").onclick = async () => {
  const s = collect();
  await chrome.storage.local.set(s);
  say("Перевіряю…");
  const p = await pickServer(s);
  const skipped = p.report.length ? ` (не відповіли: ${p.report.join("; ")})` : "";
  if (p.url) say(`OK через ${p.url}: backend=${p.info.backend}, model=${p.info.model}${skipped}`);
  else say("Немає зв'язку: " + p.report.join("; "), false);
};

load();
