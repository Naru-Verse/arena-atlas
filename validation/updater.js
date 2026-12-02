/* Arena Atlas release updates. Both editions use the same release manifest. */
(() => {
  "use strict";
  const LOCAL_BUILD = 2026120201;
  const OFFICIAL_ROOT = "https://naru-verse.github.io/arena-atlas/";
  const official = new URL(OFFICIAL_ROOT);
  const copy = document.documentElement.dataset.edition === "offline" || location.protocol === "file:";
  const path = copy ? "offline/Arena-Atlas.html" : "index.html";
  const canonical = location.origin === official.origin &&
    [official.pathname, official.pathname + "index.html"].includes(location.pathname);
  const preview = !copy && !canonical;
  const format = build => {
    const digits = String(build);
    return digits.slice(0,4) + "." + digits.slice(4,6) + "." + digits.slice(6,8) + "." + Number(digits.slice(8));
  };
  const publicFile = (name, release) => {
    const url = new URL(name, official);
    if (release) url.searchParams.set("atlas-build", String(release.build));
    return url.href;
  };
  const header = document.querySelector(".header-inner");
  if (!header || header.querySelector("[data-atlas-updates]")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "atlas-update-trigger";
  button.dataset.atlasUpdates = "";
  const actions = document.createElement("div");
  actions.className = "atlas-header-actions";
  const sheet = header.querySelector(".sheet-link");
  if (sheet) {
    if (!sheet.hasAttribute("aria-label")) sheet.setAttribute("aria-label",sheet.textContent.trim() || "Google Sheet");
    actions.append(sheet);
  }
  actions.append(button);
  header.append(actions);
  const dialog = document.createElement("dialog");
  dialog.dataset.atlasUpdateDialog = "";
  dialog.setAttribute("aria-labelledby","atlas-update-title");
  dialog.innerHTML = '<div class="dialog-inner atlas-update-content"><h2 id="atlas-update-title">Arena Atlas updates</h2>' +
    '<p class="atlas-update-version"></p><p data-atlas-update-status role="status" aria-live="polite"></p>' +
    '<div class="atlas-update-actions"><button type="button" class="button" data-atlas-apply hidden></button>' +
    '<a class="button" data-atlas-download hidden>Save updated HTML</a>' +
    '<a class="button" data-atlas-official hidden>Open published guide</a>' +
    '<button type="button" class="sub-button" data-atlas-check>Check again</button>' +
    '<button type="button" class="text-button" data-atlas-close>Close</button></div></div>';
  document.body.append(dialog);
  const field = attr => dialog.querySelector("[data-atlas-" + attr + "]");
  dialog.querySelector(".atlas-update-version").textContent =
    (copy ? "Offline file" : preview ? "Preview" : "Installed build") + " · " + format(LOCAL_BUILD);
  const external = field("official");
  external.target = "_blank";
  external.rel = "noopener noreferrer";
  external.href = official.href + location.hash;
  let release = null, status = "unchecked", lastChecked = 0, job = false, fileURL = null;
  function show(state, text) {
    status = state;
    button.dataset.atlasUpdateState = dialog.dataset.atlasUpdateState = state;
    const tags = {unchecked:"Check for updates",checking:"Checking…",current:"Up to date",available:"Update available",ahead:"Preview build",
      offline:"Offline",error:"Check updates",applying:"Updating…",downloaded:"File ready"};
    button.textContent = tags[state];
    button.setAttribute("aria-label","Arena Atlas updates · " + tags[state]);
    field("update-status").textContent = text;
    field("apply").hidden = state !== "available" || preview;
    field("apply").textContent = copy ? "Download updated HTML" : "Update and reopen";
    field("download").hidden = !fileURL;
    external.hidden = !preview && !(copy && state === "downloaded");
    field("check").disabled = state === "checking" || state === "applying";
  }
  function clearDownload() {
    if (fileURL) URL.revokeObjectURL(fileURL);
    fileURL = null;
    field("download").removeAttribute("href");
  }
  function validate(raw) {
    if (raw?.schema !== 1 || !Number.isSafeInteger(raw.build) || !/^20\d{8}$/.test(String(raw.build)) ||
        !["index.html","offline/Arena-Atlas.html"].every(name => typeof raw.sha256?.[name] === "string" &&
          /^[a-f0-9]{64}$/.test(raw.sha256[name]))) throw Error("The release information is incomplete.");
    return raw;
  }
  async function request(url, timeout, read) {
    const controller = new AbortController();
    const clock = setTimeout(()=>controller.abort(), timeout);
    try {
      const response = await fetch(url,{cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",
        redirect:"error",signal:controller.signal});
      if (!response.ok) throw Error("The release server returned " + response.status + ".");
      return await read(response);
    } finally { clearTimeout(clock); }
  }
  let checkNumber = 0;
  function manifest(fresh = false) {
    const url = new URL(publicFile("release.json"));
    if (fresh) url.searchParams.set("atlas-check",Date.now() + "-" + (++checkNumber));
    return request(url.href,12000,async res=>validate(await res.json()));
  }
  function describe() {
    if (release.build === LOCAL_BUILD)
      show("current","This " + (copy ? "file" : "build") + " matches the published version " + format(release.build) + ".");
    else if (release.build < LOCAL_BUILD)
      show("ahead","This build is newer than the published version " + format(release.build) + ".");
    else show("available","Version " + format(release.build) + " is available. " + (preview
      ? "Open the published guide to use it." : copy
        ? "Download and open the new HTML file. To keep the same file path, replace your previous copy when saving."
        : "Updating reopens this page on the same route. Save any unsaved edits first."));
  }
  const offlineText = "The release server cannot be checked while offline. Your current guide is available.";
  function fail(error) {
    if (navigator.onLine === false) show("offline",offlineText);
    else show("error",(error?.name === "AbortError" ? "The release request timed out." :
      error instanceof TypeError ? "The release server could not be reached." : error?.message || "The release could not be checked.") +
      " You can keep using this build and check again.");
  }
  async function check(fresh = false) {
    if (job) return;
    if (navigator.onLine === false) { show("offline",offlineText); return; }
    job = true;
    show("checking","Checking the published Arena Atlas version…");
    try {
      const next = await manifest(fresh);
      if (release?.build !== next.build || release.sha256[path] !== next.sha256[path]) clearDownload();
      release = next;
      lastChecked = Date.now();
      describe();
    } catch (error) { release = null; fail(error); }
    finally { job = false; }
  }
  async function digest(bytes) {
    if (!window.crypto?.subtle) throw Error("This browser cannot verify the SHA-256 checksum. Open the published guide in a browser with secure download support.");
    const bits = await window.crypto.subtle.digest("SHA-256",bytes);
    return Array.from(new Uint8Array(bits),byte=>byte.toString(16).padStart(2,"0")).join("");
  }
  async function stage(worker, hash) {
    return new Promise((resolve,reject)=>{
      const channel = new MessageChannel();
      const finish = error => {
        clearTimeout(timeout);
        channel.port1.close();
        if (error) reject(Error(error)); else resolve();
      };
      const timeout = setTimeout(()=>finish("The app cache did not confirm the update. Check again."),45000);
      channel.port1.onmessage = event => finish(event.data?.ok ? "" : "The app cache could not verify the selected update.");
      try { worker.postMessage({type:"ATLAS_STAGE_UPDATE",sha256:hash},[channel.port2]); }
      catch { finish("The app cache is unavailable."); }
    });
  }
  async function apply() {
    if (job || !release || status !== "available" || preview) return;
    job = true;
    show("applying",copy ? "Verifying the new offline file…" : "Verifying the new site build…");
    try {
      release = await manifest(true);
      if (release.build <= LOCAL_BUILD) { describe(); return; }
      const expected = release.sha256[path];
      if (copy || !navigator.serviceWorker?.controller) {
        const bytes = await request(publicFile(path,release),45000,res=>res.arrayBuffer());
        if (await digest(bytes) !== expected) throw Error("The file and the published checksum differ. The release may still be deploying.");
        if (copy) {
          clearDownload();
          fileURL = URL.createObjectURL(new Blob([bytes],{type:"text/html;charset=utf-8"}));
          const save = field("download");
          save.href = fileURL;
          save.download = "Arena-Atlas.html";
          show("downloaded","Version " + format(release.build) + " passed verification. Open the downloaded HTML to use it. If the download did not start, use Save updated HTML.");
          save.click();
          return;
        }
      } else {
        await stage(navigator.serviceWorker.controller,expected);
      }
      const address = new URL(location.href);
      address.searchParams.set("atlas-update",expected);
      address.searchParams.set("atlas-build",String(release.build));
      location.replace(address.href);
    } catch (error) { fail(error); }
    finally { job = false; }
  }
  function open() {
    external.href = official.href + location.hash;
    if (!dialog.open) dialog.showModal();
    check(true);
  }
  button.addEventListener("click",open);
  field("check").addEventListener("click",()=>check(true));
  field("apply").addEventListener("click",apply);
  field("close").addEventListener("click",()=>dialog.close());
  dialog.addEventListener("close",()=>button.focus({preventScroll:true}));
  const landed = new URL(location.href);
  const attempted = landed.searchParams.get("atlas-build");
  if (canonical && landed.searchParams.has("atlas-update")) {
    landed.searchParams.delete("atlas-build"); landed.searchParams.delete("atlas-update");
    history.replaceState(history.state,"",landed.href);
  }
  show("unchecked","The latest published version has not yet been checked.");
  if (canonical && attempted && Number(attempted) > LOCAL_BUILD) {
    show("error","An older cached page reopened. Check again when the release has finished deploying.");
    dialog.showModal();
  } else if (!copy) check();
  else if (navigator.onLine === false) show("offline",offlineText);
  window.addEventListener("online",()=>{
    if (!copy) check();
    else show("unchecked","You can check the latest published version.");
  });
  window.addEventListener("offline",()=>{ if (!job) show("offline",offlineText); });
  document.addEventListener("visibilitychange",()=>{
    if (!copy && !document.hidden && Date.now()-lastChecked > 900000 && !job && status !== "downloaded") check();
  });
})();
