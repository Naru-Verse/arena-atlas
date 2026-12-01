/* Generated from the public Arena Atlas release. Regenerate with scripts/build-offline.py. */
"use strict";

const RELEASE = "68122e12dd04a8946323";
const ASSETS = {"atlas-192.png":["sha256-IqiMXYyd+q19t2UgI+aHXpJN9BOpwsog39VLgjNr28o=","22a88c5d8c9d"],"atlas-512.png":["sha256-fbo2DG3/VGlD6X1ki1rJNl2JpXdUDvQry1/CFmSVEb8=","7dba360c6dff"],"index.html":["sha256-xiY+QYHjuoKpzXxE5Wcg+HWw85ZDPDm5tQn4RHjpXZU=","c6263e4181e3"],"manifest.webmanifest":["sha256-6mDG04pTi7SiFNfrX1cUypimQXiV5En6oC0Guz4/9TY=","ea60c6d38a53"],"offline/Arena-Atlas.html":["sha256-OU4xuKkzPlRMENcV5EYkJ3fxBwXrzo+y3AFff4S/d8M=","394e31b8a933"]};
const scope = new URL(self.registration.scope);
const cachePrefix = "arena-atlas|" + scope.pathname + "|";
const cacheName = cachePrefix + RELEASE;
const absolute = path => new URL(path, scope).href;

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
      if (name.startsWith(cachePrefix) && name !== cacheName) await caches.delete(name);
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
