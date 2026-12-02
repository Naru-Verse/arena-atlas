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
'''
    old_cleanup = 'name.startsWith(cachePrefix) && name !== cacheName'
    for marker in (head, guard, old_cleanup):
        if text.count(marker) != 1:
            raise ValueError(f"Unexpected Arena Atlas worker format at {marker!r}")
    return (text.replace(head, insert + head)
            .replace(guard, nav + guard)
            .replace(old_cleanup, old_cleanup + ' && name !== stagedUpdates'))


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("original", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.write_bytes(patch_worker(args.original.read_bytes().decode("utf-8")).encode("utf-8"))
