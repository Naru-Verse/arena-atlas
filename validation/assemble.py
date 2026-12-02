"""Rebuild the release from its editable project and check the archive round trip."""
import base64
import difflib
import gzip
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
PAGES = ("index.html", "offline/Arena-Atlas.html")
PRODUCTS = (*PAGES, "sw.js", "release.json")
CHECKS = ("test-defense-priorities.cjs", "test-scout-coverage.cjs")


def git_blob(data):
    return hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()


def transfer(before, after):
    a, b = [v.decode().split("\n") for v in (before, after)]
    originals = {line: i for i, line in enumerate(a)}
    ops = [[x, y, [originals.get(s, s) for s in b[u:v]]]
           for kind, x, y, u, v in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes() if kind != "equal"]
    return [git_blob(before), git_blob(after), ops]


def extract(package, directory):
    with ZipFile(package) as archive:
        assert archive.testzip() is None
        archive.extractall(directory)
    [builder] = directory.rglob("scripts/build-offline.py")
    return builder.parent.parent


def run_builder(project, output):
    subprocess.run([sys.executable, project / "scripts/build-offline.py", "--pages-dir", output], cwd=project, check=True)


def update_source(project):
    dist = project / "dist"
    subprocess.run([sys.executable, HERE / "integrate.py", dist / "data/community-research.js",
                    dist / "app.js", dist / "defense-ui.js"], check=True)
    updater = (HERE / "updater.js").read_text().strip()
    lab = dist / "lab.js"
    lab.write_text(lab.read_text().rstrip() + "\n\n" + updater + "\n")
    css = (HERE / "style.css").read_text().strip()
    (dist / "update.css").write_text(css + "\n")
    template = dist / "index.html"
    html = template.read_text()
    anchor = re.search(r'^.*<link rel="stylesheet" href="\./team-planner\.css[^"]*">\s*$', html, re.M)
    if not anchor:
        raise ValueError("Missing stylesheet insertion point")
    template.write_text(html[:anchor.end()] + '\n  <link rel="stylesheet" href="./update.css">' + html[anchor.end():])
    from patch_worker import patch_worker
    sw = project / "scripts/worker-template.mjs"
    sw.write_text(patch_worker(sw.read_text()))
    shutil.copyfile(HERE / "build-offline.py", project / "scripts/build-offline.py")
    shutil.copyfile(HERE / "test-release-worker.cjs", project / "tests/test-release-worker.cjs")
    readme = project / "README.md"
    text = readme.read_text()
    section = "## Checking for a new edition"
    assert section not in text
    readme.write_text(text.rstrip() + "\n\n" + section + "\n\n"
                      + "Use **Check for updates** in the header to check the published Arena Atlas release. "
                      + "The standalone edition can save a verified copy to your device.\n\n"
                      + "For each public release, increment `LOCAL_BUILD` in `dist/lab.js` "
                      + "(use `YYYYMMDDNN`, where `NN` is the release number for that day). "
                      + "The Pages build generates `release.json` from that value and the SHA-256 digests of the two finished HTML files. "
                      + "Publish the generated manifest, both HTML files and `sw.js` together.\n")


def validate(release, project):
    record = json.loads((release / "release.json").read_bytes())
    assert record["schema"] == 1 and record["build"] >= 2026120201
    for path in PAGES:
        page = release / path
        assert record["sha256"][path] == hashlib.sha256(page.read_bytes()).hexdigest(), path
        for test in CHECKS:
            subprocess.run(["node", project / "scripts" / test, page], check=True)
    subprocess.run(["node", project / "tests/test-release-worker.cjs", release / "sw.js"], check=True)
    sw = (release / "sw.js").read_text()
    assets = json.loads(re.search(r"^const ASSETS = (\{.*\});$", sw, re.M)[1])
    for name, (sri, revision) in assets.items():
        digest = hashlib.sha256((release / name).read_bytes())
        assert sri == "sha256-" + base64.b64encode(digest.digest()).decode(), name
        assert revision == digest.hexdigest()[:12], name


def main():
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        project = extract(REPO / "arena-atlas-source.zip", root / "source")
        update_source(project)
        release = root / "release"
        run_builder(project, release)
        validate(release, project)
        rebuilt = root / "rebuilt"
        released_source = extract(release / "arena-atlas-source.zip", root / "new-source")
        run_builder(released_source, rebuilt)
        for name in (*PRODUCTS, "README.md"):
            assert (release / name).read_bytes() == (rebuilt / name).read_bytes(), f"Reproducibility failure: {name}"
        validate(rebuilt, released_source)
        patch = {}
        for name in PRODUCTS:
            old = b"" if name == "release.json" else (REPO / name).read_bytes()
            new = (release / name).read_bytes()
            patch[name] = transfer(old, new)
        for name in (*PRODUCTS, "arena-atlas-source.zip", "README.md"):
            shutil.copyfile(release / name, REPO / name)
        raw = json.dumps(patch, ensure_ascii=False, separators=(",", ":")).encode()
        (HERE / "canonical-pages.b64").write_bytes(base64.b64encode(gzip.compress(raw, mtime=0)))
        print("Release JSON, worker, hosted guide, offline guide and README rebuild byte-for-byte from the shipped source ZIP.")


if __name__ == "__main__":
    main()
