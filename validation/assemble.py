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
    if (HERE / "sim/apply_sim.py").is_file():
        sys.path.insert(0, str(HERE / "sim"))
        from apply_sim import apply_sim
        apply_sim(project, HERE / "sim")
        shutil.copyfile(HERE / "sim/test-one-click.cjs", project / "tests/test-one-click.cjs")
    if (HERE / "files/patch_folder.py").is_file():
        sys.path.insert(0, str(HERE / "files"))
        from patch_folder import patch_trial_ui
        trial = dist / "trial-ui.js"
        trial.write_text(patch_trial_ui(trial.read_text()))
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
    shutil.copyfile(HERE / "build_pwa.py", project / "scripts/build_pwa.py")
    shutil.copyfile(HERE / "test-release-worker.cjs", project / "tests/test-release-worker.cjs")
    shutil.copyfile(HERE / "test-studies.cjs", project / "tests/test-studies.cjs")
    if (HERE / "files/test-receipt-folder.cjs").exists():
        shutil.copyfile(HERE / "files/test-receipt-folder.cjs", project / "tests/test-receipt-folder.cjs")
    readme = project / "README.md"
    text = readme.read_text()
    if (HERE / "sim/apply_sim.py").is_file():
        existing = "On desktop Chrome or Edge, the optional [Arena EX-S results helper]"
        assert text.count(existing) == 1
        text = text.replace(existing, "On a recommended attack, choose **Run 10 fights in Arena EX-S** with the desktop helper installed. "
                           + "Keep both tabs open for the result to return to the attack card. "
                           + "To use the standalone HTML with this helper, enable **Allow access to file URLs** in the extension details.\n\n"
                           + existing)
    if (HERE / "files/patch_folder.py").is_file():
        existing = "The EX-S receipt importer matches completed batches by both teams and their positions."
        assert text.count(existing) == 1
        text = text.replace(existing, existing + " You can select the folder where you save Arena EX-S receipts and review the matching files for the current attack or defense. "
                            + "The scan runs locally. You can change or forget the folder in the importer.")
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
        subprocess.run(["node", project / "tests/test-studies.cjs", page], check=True)
        if (project / "tests/test-receipt-folder.cjs").exists():
            subprocess.run(["node", project / "tests/test-receipt-folder.cjs", page], check=True)
    subprocess.run(["node", project / "tests/test-release-worker.cjs", release / "sw.js"], check=True)
    sw = (release / "sw.js").read_text()
    assets = json.loads(re.search(r"^const ASSETS = (\{.*\});$", sw, re.M)[1])
    for name, (sri, revision) in assets.items():
        digest = hashlib.sha256((release / name).read_bytes())
        assert sri == "sha256-" + base64.b64encode(digest.digest()).decode(), name
        assert revision == digest.hexdigest()[:12], name
    with ZipFile(release / "arena-atlas-exs-helper.zip") as addon:
        assert addon.testzip() is None
        for member in addon.namelist():
            assert addon.read(member) == (project / "companion-helper" / member).read_bytes(), member
        if (HERE / "sim/apply_sim.py").exists():
            manifest = json.loads(addon.read("manifest.json"))
            assert manifest["version"] == "1.2.0"
            for entry in manifest["content_scripts"]:
                for script in entry["js"]:
                    assert script in addon.namelist(), script
            print(f"Verified the {manifest['version']} helper and its registered scripts.")
    if (project / "tests/test-one-click.cjs").exists():
        subprocess.run(["node", project / "tests/test-one-click.cjs", project], check=True)


def main():
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        project = extract(REPO / "arena-atlas-source.zip", root / "source")
        update_source(project)
        release = root / "release"
        run_builder(project, release)
        rebuilt = root / "rebuilt"
        released_source = extract(release / "arena-atlas-source.zip", root / "new-source")
        run_builder(released_source, rebuilt)
        for name in (*PRODUCTS, "README.md", "arena-atlas-exs-helper.zip"):
            assert (release / name).read_bytes() == (rebuilt / name).read_bytes(), f"Reproducibility failure: {name}"
        validate(rebuilt, released_source)
        patch = {}
        for name in PRODUCTS:
            old = b"" if name == "release.json" else (REPO / name).read_bytes()
            new = (release / name).read_bytes()
            patch[name] = transfer(old, new)
        for name in (*PRODUCTS, "arena-atlas-source.zip", "arena-atlas-exs-helper.zip", "README.md"):
            shutil.copyfile(release / name, REPO / name)
        raw = json.dumps(patch, ensure_ascii=False, separators=(",", ":")).encode()
        (HERE / "canonical-pages.b64").write_bytes(base64.b64encode(gzip.compress(raw, mtime=0)))
        (HERE / "helper.b64").write_bytes(base64.b64encode((release / "arena-atlas-exs-helper.zip").read_bytes()))
        print("Release JSON, worker, hosted guide, offline guide and README rebuild byte-for-byte from the shipped source ZIP.")


if __name__ == "__main__":
    main()
