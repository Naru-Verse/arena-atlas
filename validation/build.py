"""Build and validate the clean release objects on the temporary build branch."""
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


def git_blob(data):
    return hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()


def apply_release_edits():
    patch = json.loads(gzip.decompress(base64.b64decode(Path("validation/pages.b64").read_bytes())))
    for name, (before, after, edits) in patch.items():
        path = Path(name)
        data = path.read_bytes()
        if git_blob(data) != before:
            raise ValueError(f"{name} has changed since this release was prepared")
        if name == "index.html":
            Path("validation/baseline.html").write_bytes(data)
        lines = data.decode().split("\n")
        for a, b, inserted in reversed(edits):
            lines[a:b] = inserted
        new = "\n".join(lines).encode()
        if git_blob(new) != after:
            raise ValueError(f"Incorrect output for {name}")
        path.write_bytes(new)


def verify_worker():
    content = Path("sw.js").read_text()
    assets = json.loads(re.search(r"^const ASSETS = (\{.*\});$", content, re.M)[1])
    for name, (sri, revision) in assets.items():
        digest = hashlib.sha256(Path(name).read_bytes())
        assert sri == "sha256-" + base64.b64encode(digest.digest()).decode(), name
        assert revision == digest.hexdigest()[:12], name
    link = re.search(r'href="(?:\./)?offline/Arena-Atlas\.html(?:\?v=([^"]+))?"', Path("index.html").read_text())
    assert link and link[1] in (None, assets["offline/Arena-Atlas.html"][1]), "Offline download target"


def verify_rebuild():
    archive_path = Path("arena-atlas-source.zip")
    with tempfile.TemporaryDirectory() as tmp:
        dest = Path(tmp)
        with ZipFile(archive_path) as bundle:
            bundle.extractall(dest / "source")
        [builder] = (dest / "source").rglob("scripts/build-offline.py")
        source = builder.parent.parent
        output = dest / "rebuilt"
        subprocess.run([sys.executable, builder, "--pages-dir", output], cwd=source, check=True)
        pages = ("index.html", "offline/Arena-Atlas.html")
        for name in pages:
            expected = Path(name).read_text()
            actual = (output / name).read_text()
            scripts = lambda s: [v.strip() for v in re.findall(r"<script>(.*?)</script>", s, re.S)]
            a, b = scripts(expected), scripts(actual)
            if a != b:
                delta = [i for i, (x, y) in enumerate(zip(a, b)) if x != y]
                raise ValueError(f"{name}: script counts {len(a)}, {len(b)}, mismatches {delta}")
            print(f"{name}: {len(a)} scripts match the tested edition. Byte match: {expected == actual}")
            shell = lambda s: re.sub(r"<(style|script)>.*?</\1>", "", s, flags=re.S)
            if expected != actual:
                for line in list(difflib.unified_diff(shell(expected).splitlines(), shell(actual).splitlines(), n=1))[:24]:
                    print(line[:200])
            assert re.sub(r"\s+", "", shell(expected)) == re.sub(r"\s+", "", shell(actual)), f"{name}: markup mismatch"
            # CSS blocks can be joined in the archive builder. Check the rules that
            # were added in this release are present after a source rebuild.
            css = lambda h: re.findall(r"<style>(.*?)</style>", h, re.S)
            old = css(Path("validation/baseline.html").read_text())
            compiled = "\n".join(css(actual))
            for block in css(expected):
                if block not in old and block.strip() not in compiled:
                    raise ValueError(f"{name}: new stylesheet missing from the editable build")
        if Path("validation/pages.b64").exists():
            tests = ["test-defense-priorities.cjs", "test-scout-coverage.cjs"]
            for name in tests:
                for page in pages:
                    subprocess.run(["node", source / "scripts" / name, output / page], check=True)
            canonical = {}
            for name in (*pages, "sw.js"):
                old = Path(name).read_bytes()
                new = (output / name).read_bytes()
                if old != new:
                    canonical[name] = transfer_patch(old, new)
                shutil.copyfile(output / name, name)
            raw = json.dumps(canonical, ensure_ascii=False, separators=(",", ":")).encode()
            Path("validation/canonical-pages.b64").write_bytes(base64.b64encode(gzip.compress(raw, mtime=0)))
            verify_worker()


def transfer_patch(before, after):
    a = before.decode().split("\n")
    b = after.decode().split("\n")
    originals = {line: i for i, line in enumerate(a)}
    ops = [[x, y, [originals.get(s, s) for s in b[u:v]]]
           for kind, x, y, u, v in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes() if kind != "equal"]
    return [git_blob(before), git_blob(after), ops]


def main():
    if not Path("validation/pages.b64").exists():
        Path("validation/baseline.html").write_bytes(Path("index.html").read_bytes())
        verify_worker()
        verify_rebuild()
        return
    apply_release_edits()
    verify_worker()
    cmd = [sys.executable, "validation/rebuild-source.py", "validation/baseline.html", "index.html",
           "arena-atlas-source.zip", "validation/source.zip"]
    for test in map(Path, ("validation/test-defense-priorities.cjs", "validation/test-scout-coverage.cjs")):
        cmd += ["--add", f"scripts/{test.name}={test}"]
    subprocess.run(cmd, check=True)
    Path("validation/source.zip").replace("arena-atlas-source.zip")
    verify_rebuild()


if __name__ == "__main__":
    main()
