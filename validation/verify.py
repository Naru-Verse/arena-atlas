"""Verify the bundled web and offline editions and the editable archive."""
import base64
import hashlib
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile


def run(*arguments):
    subprocess.run(arguments, check=True)


def build(project, folder):
    run(sys.executable, project / "scripts/build-offline.py", "--pages-dir", folder)


def main(project, release):
    run("node", "--test", *sorted((project / "tests").glob("*.test.cjs")),
        *sorted((project / "scripts").glob("test-account-*.mjs")))
    build(project, release)
    editions = ("index.html", "offline/Arena-Atlas.html")
    manifest = json.loads((release / "release.json").read_bytes())
    assert manifest["schema"] == 1 and manifest["build"] == 2026120203
    for filename in editions:
        page = release / filename
        assert manifest["sha256"][filename] == hashlib.sha256(page.read_bytes()).hexdigest()
        assert b"Open NIKKE Lab online import" in page.read_bytes()
        for script in ("scripts/test-defense-priorities.cjs", "scripts/test-scout-coverage.cjs",
                       "tests/test-studies.cjs", "tests/test-receipt-folder.cjs"):
            run("node", project / script, page)
    run("node", project / "tests/test-one-click.cjs", project)
    run("node", project / "tests/test-roster-folder-ui.cjs", release)
    run("node", project / "tests/test-release-worker.cjs", release / "sw.js")
    assets = json.loads(re.search(r"^const ASSETS = (\{.*\});$", (release / "sw.js").read_text(), re.M)[1])
    for name, (sri, revision) in assets.items():
        digest = hashlib.sha256((release / name).read_bytes())
        assert sri == "sha256-" + base64.b64encode(digest.digest()).decode()
        assert revision == digest.hexdigest()[:12]
    with tempfile.TemporaryDirectory() as temporary:
        root = Path(temporary)
        with ZipFile(release / "arena-atlas-source.zip") as source:
            assert source.testzip() is None
            source.extractall(root / "source")
            build(root / "source", root / "rebuild")
            with ZipFile(root / "rebuild/arena-atlas-source.zip") as second:
                assert set(source.namelist()) == set(second.namelist())
                for name in source.namelist():
                    assert source.read(name) == second.read(name), name
        for path in release.rglob("*"):
            if path.is_file() and path.name != "arena-atlas-source.zip":
                assert path.read_bytes() == (root / "rebuild" / path.relative_to(release)).read_bytes(), path
    print("Both editions, update manifest, worker and editable project contents reproduce.")


if __name__ == "__main__":
    main(*(Path(value).resolve() for value in sys.argv[1:]))
