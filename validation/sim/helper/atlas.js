// Isolated content script on Arena Atlas. A trusted click grants one local request.
(() => {
  "use strict";
  if (location.protocol === "file:" && !/^Arena-Atlas(?:[ -].*)?\.html$/i.test(decodeURIComponent(location.pathname.split("/").pop()))) return;
  function announce() {
    document.documentElement.dataset.atlasExsHelper = "1.2";
    window.dispatchEvent(new Event("atlas-exs-ready"));
  }
  if(document.documentElement) announce();
  else document.addEventListener("DOMContentLoaded",announce,{once:true});
  let grant = null;
  document.addEventListener("click", event => {
    const button = event.target.closest?.('[data-bd="run-exs"]');
    if (!event.isTrusted || !button || button.disabled) return;
    grant = crypto.randomUUID();
    button.dataset.atlasGrant = grant;
    const issued = grant;
    setTimeout(() => { if (grant === issued) grant = null; }, 1200);
  }, true);
  function relay(message) {
    window.dispatchEvent(new CustomEvent("atlas-exs-update", {detail:JSON.stringify(message)}));
  }
  window.addEventListener("atlas-exs-run", async event => {
    let request;
    try { request = JSON.parse(event.detail); } catch { return; }
    if (!grant || request.id !== grant) return;
    grant = null;
    try {
      const reply = await chrome.runtime.sendMessage({type:"launch", id:request.id, packet:request.packet});
      if (!reply?.ok) throw Error(reply?.error || "The desktop helper could not open Arena EX-S.");
    } catch (error) {
      relay({id:request.id,type:"failed",message:error.message || "Reload Atlas after updating the desktop helper."});
    }
  });
  chrome.runtime.onMessage.addListener(message => { if (message?.type === "atlas-update") relay(message.update); });
})();
