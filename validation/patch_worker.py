"""Extend the generated and editable Arena Atlas workers with verified updates."""

from pathlib import Path


def patch_worker(text):
    head = 'self.addEventListener("install", event => {'
    insert = '''const stagedUpdates = cachePrefix + "verified-updates";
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

'''
    guard = '  // Only release paths and the builder\'s exact version query are eligible.'
    nav = '''  const updateSHA = url.searchParams.get("atlas-update");
  if (request.mode === "navigate" && (url.pathname === scope.pathname || url.pathname === scope.pathname + "index.html") &&
      updateSHA && /^[a-f0-9]{64}$/.test(updateSHA)) {
    event.respondWith((async () => {
      try {
        const key = updateKey(updateSHA);
        let updated = await caches.match(key, {cacheName:stagedUpdates});
        if (!updated) {
          await stagePublished(updateSHA);
          updated = await caches.match(key, {cacheName:stagedUpdates});
        }
        if (!updated) throw Error("Verified page unavailable.");
        const installed = await caches.open(cacheName);
        // Keep the applied shell offline until the new worker finishes installing its other assets.
        await installed.put(absolute("index.html?atlas-applied"), updated.clone());
        return updated;
      } catch {
        return offlineShell();
      }
    })());
    return;
  }
'''
    old_cleanup = 'name.startsWith(cachePrefix) && name !== cacheName'
    fallback = '  return (await caches.match(absolute("index.html"), {cacheName})) || Response.error();'
    helper = '''async function offlineShell() {
  return (await caches.match(absolute("index.html?atlas-applied"), {cacheName})) ||
    (await caches.match(absolute("index.html"), {cacheName})) || Response.error();
}

'''
    nav_query = '  if (url.search && !/^\\?v=[0-9a-f]{12}$/.test(url.search)) return;'
    asset_guard = '  if (!Object.hasOwn(ASSETS,relative)) return;'
    for marker in (head, guard, old_cleanup, nav_query, asset_guard, fallback):
        if text.count(marker) != 1:
            raise ValueError(f"Unexpected Arena Atlas worker format at {marker!r}")
    return (text.replace(head, insert + helper + head)
            .replace(fallback, '  return offlineShell();')
            .replace(guard, nav + guard)
            .replace(nav_query + '\n', '')
            .replace(asset_guard, nav_query + '\n' + asset_guard)
            .replace(old_cleanup, old_cleanup + ' && name !== stagedUpdates'))


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("original", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.write_bytes(patch_worker(args.original.read_bytes().decode("utf-8")).encode("utf-8"))
