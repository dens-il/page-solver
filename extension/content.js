// Page-level hotkeys. Declared as a content script for every page (Alt+W opens the chat anywhere) and also
// injected with the overlay (background.js paint()). Uses e.code, so it works with any layout (UA/SK/EN).
(() => {
  // After an extension update the old copy of this script loses its connection (chrome.runtime.id
  // becomes undefined): then a fresh copy must take over instead of being blocked by the guard.
  if (window.__psHotkeysAlive && window.__psHotkeysAlive()) return;
  const alive = () => { try { return !!chrome.runtime.id; } catch (e) { return false; } };
  window.__psHotkeysAlive = alive;

  const box = () => {
    const h = document.getElementById("__page_solver_overlay__");
    return h && h.shadowRoot && h.shadowRoot.querySelector(".box");
  };
  const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => {});

  async function copy(text, label) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
      const r = await chrome.runtime.sendMessage({ type: "copyText", text }).catch(() => null);
      ok = !!(r && r.ok);
    }
    send({ type: "flash", text: ok ? `✓ скопійовано: ${label}` : "не вдалося скопіювати" });
  }

  window.addEventListener("keydown", (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !alive()) return;
    if (e.code === "KeyW") { // emergency chat window, works on any page
      send({ type: "openChat" });
      e.preventDefault(); e.stopPropagation();
      return;
    }
    if (!document.getElementById("__page_solver_overlay__")) return; // no answer on this page
    const a = window.__psAnswer;
    let handled = true;
    switch (e.code) {
      case "Equal":
      case "NumpadAdd":
        send({ type: "opacity", delta: +0.02 });
        break;
      case "Minus":
      case "NumpadSubtract":
        send({ type: "opacity", delta: -0.02 });
        break;
      case "KeyS":
        send({ type: "selectable" });
        break;
      case "ArrowUp":
      case "ArrowDown": {
        const b = box();
        if (b) b.scrollBy({ top: (e.code === "ArrowUp" ? -1 : 1) * b.clientHeight * 0.8 });
        break;
      }
      default: {
        const m = /^(Digit|Numpad)([1-9])$/.exec(e.code);
        if (m && a) {
          const i = Number(m[2]) - 1;
          if (a.blocks.length && a.blocks[i]) copy(a.blocks[i].body, a.blocks[i].title);
          else if (!a.blocks.length && i === 0) copy(a.text, "усе");
          else handled = false;
        } else handled = false;
      }
    }
    if (handled) { e.preventDefault(); e.stopPropagation(); }
  }, true);
})();
