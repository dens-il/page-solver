chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.target !== "offscreen" || msg.type !== "copy") return;
  const ta = document.getElementById("buf");
  ta.value = msg.text;
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
  sendResponse(ok);
});
