/* Generated from the public Arena Atlas release. Regenerate with scripts/build-offline.py. */
"use strict";

const RELEASE = "3019a397528b50c906a4";
const ASSETS = {"atlas-192.png":["sha256-IqiMXYyd+q19t2UgI+aHXpJN9BOpwsog39VLgjNr28o=","22a88c5d8c9d"],"atlas-512.png":["sha256-fbo2DG3/VGlD6X1ki1rJNl2JpXdUDvQry1/CFmSVEb8=","7dba360c6dff"],"index.html":["sha256-3tWYpCuJ76IMChwuLJ67APQfHpeB2A49kg+gGfIFXsU=","ded598a42b89"],"manifest.webmanifest":["sha256-6mDG04pTi7SiFNfrX1cUypimQXiV5En6oC0Guz4/9TY=","ea60c6d38a53"],"offline/Arena-Atlas.html":["sha256-/mz4j+FzU2chW13sTEkEB7MhLgHRunrEcEgB46hexTM=","fe6cf88fe173"]};
const scope = new URL(self.registration.scope);
const cachePrefix = "arena-atlas|" + scope.pathname + "|";
const cacheName = cachePrefix + RELEASE;
const absolute = path => new URL(path, scope).href;

const stagedUpdates = cachePrefix + "verified-updates";
const updateKey = sha => absolute("index.html?atlas-update=" + sha);
async function stagePublished(sha) {
  const url = new URL("index.html", scope);
  url.searchParams.set("atlas-content", sha);
  const integrity = "sha256-" + btoa(String.fromCharCode(...sha.match(/../g).map(pair => parseInt(pair,16))));
  const fresh = await fetch(url.href, {cache:"no-store", credentials:"omit", redirect:"error",
    referrerPolicy:"no-referrer", integrity});
  if (!fresh.ok) throw Error("Update unavailable.");
  const cache = await caches.open(stagedUpdates);
  // consume the verified response before acknowledging; SRI rejects mismatched bytes.
  await cache.put(updateKey(sha), fresh);
  const keys = await cache.keys();
  for (const key of keys.slice(0,-2)) await cache.delete(key);
}
self.addEventListener("message", event => {
  const message = event.data;
  const reply = event.ports[0];
  if (message?.type !== "ATLAS_STAGE_UPDATE" || !reply) return;
  if (!/^[a-f0-9]{64}$/.test(message.sha256) || typeof event.source?.url !== "string" ||
      !event.source.url.startsWith(scope.href)) { reply.postMessage({ok:false}); return; }
  event.waitUntil(stagePublished(message.sha256)
    .then(() => reply.postMessage({ok:true}), () => reply.postMessage({ok:false})));
});

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    // addAll is atomic. Integrity protects against a partially propagated GitHub Pages deploy.
    const files = Object.entries(ASSETS).map(([path, [integrity]]) => new Request(absolute(path), {
      cache:"reload", credentials:"omit", integrity, referrerPolicy:"no-referrer"
    }));
    await cache.addAll(files);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(cachePrefix) && name !== cacheName && name !== stagedUpdates) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

async function navigate(request) {
  // Always allow a newly published HTML release through on the next visit.
  // Never write a live response to the release cache; the installer verifies its contents.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const fresh = await fetch(request, {cache:"no-cache", signal:controller.signal});
    if (fresh.ok) return fresh;
  } catch { /* Offline, a network timeout, or Pages briefly unavailable. */ }
  finally { clearTimeout(timeout); }
  return (await caches.match(absolute("index.html"), {cacheName})) || Response.error();
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const updateSHA = url.searchParams.get("atlas-update");
  if (request.mode === "navigate" && (url.pathname === scope.pathname || url.pathname === scope.pathname + "index.html") &&
      updateSHA && /^[a-f0-9]{64}$/.test(updateSHA)) {
    event.respondWith((async () => {
      const cached = await caches.match(updateKey(updateSHA), {cacheName:stagedUpdates});
      if (cached) return cached;
      try {
        await stagePublished(updateSHA);
        return (await caches.match(updateKey(updateSHA), {cacheName:stagedUpdates})) || Response.error();
      } catch {
        return (await caches.match(absolute("index.html"), {cacheName})) || Response.error();
      }
    })());
    return;
  }
  // Only release paths and the builder's exact version query are eligible.
  if (url.search && !/^\?v=[0-9a-f]{12}$/.test(url.search)) return;
  const relative = url.pathname.slice(scope.pathname.length);
  if (request.mode === "navigate" && (!relative || relative === "index.html")) {
    event.respondWith(navigate(request));
    return;
  }
  if (!Object.hasOwn(ASSETS,relative)) return;
  event.respondWith((async () => {
    const cached = await caches.match(absolute(relative), {cacheName});
    const version = url.searchParams.get("v");
    if (cached && (!version || ASSETS[relative][1] === version)) return cached;
    // A newer page can request assets while its worker installs in the background.
    try {
      const fresh = await fetch(request);
      if (fresh.ok || !cached) return fresh;
    } catch { /* Use the installed public asset if the network is down. */ }
    return cached || Response.error();
  })());
});
