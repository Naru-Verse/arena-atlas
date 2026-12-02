"""Generate an integrity-checked service worker for a split or bundled Pages release."""

import base64
import hashlib
import json
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

TEMPLATE = Path(__file__).with_name("worker-template.mjs")
PACKAGED = ("index.html", "offline/Arena-Atlas.html", "manifest.webmanifest", "atlas-192.png", "atlas-512.png")


class StaticLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.files = set()

    def handle_starttag(self, tag, attrs):
        info = dict(attrs)
        if tag == "script" and info.get("src"):
            source = info["src"]
        elif tag == "link" and info.get("rel") in ("stylesheet", "preload"):
            source = info.get("href", "")
        else:
            return
        parts = urlsplit(source)
        if parts.scheme or parts.netloc:
            return
        if parts.path.startswith("/") or ".." in parts.path.split("/"):
            raise ValueError(f"Expected a relative static dependency, got {parts.path}")
        self.files.add(unquote(parts.path).removeprefix("./"))


def write_worker(directory: Path):
    root = Path(directory).resolve()
    links = StaticLinks()
    links.feed((root / "index.html").read_text(encoding='utf-8'))
    names = set(PACKAGED) | links.files
    # The source checkout uses local art/fonts plus many lazy-loaded unit portraits.
    # The published HTML embeds those bytes and needs only the public release files.
    for folder in ("art", "assets"):
        for path in (root / folder).rglob("*"):
            if path.is_file() and path.suffix.lower() in {".svg", ".webp", ".png", ".jpg", ".jpeg", ".woff", ".woff2"}:
                names.add(path.relative_to(root).as_posix())
    assets = {}
    for name in sorted(names):
        digest = hashlib.sha256((root / name).read_bytes())
        assets[name] = ["sha256-" + base64.b64encode(digest.digest()).decode(), digest.hexdigest()[:12]]
    encoded = json.dumps(assets, separators=(",", ":"), ensure_ascii=True)
    template = TEMPLATE.read_text(encoding='utf-8')
    version = hashlib.sha256((template + encoded).encode()).hexdigest()[:20]
    output = template.replace("__ATLAS_RELEASE__", json.dumps(version)).replace("__ATLAS_ASSETS__", encoded)
    (root / "sw.js").write_bytes(output.encode("utf-8"))
    return version


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    print(write_worker(parser.parse_args().directory))

