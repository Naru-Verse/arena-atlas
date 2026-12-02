"""Rebuild the editable Arena Atlas archive from its published HTML changes.

python rebuild-source.py BASE.html UPDATED.html ORIGINAL.zip UPDATED.zip \
    [--helper arena-atlas-exs-helper.zip] [--readme README.md] \
    [--add scripts/test-example.cjs=./test-example.cjs]

Inputs are read only. The output is replaced atomically after validation.
"""
import argparse
import copy
import difflib
import json
import os
from pathlib import Path, PurePosixPath
import re
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def one(values, label):
    values = list(values)
    if len(values) != 1:
        raise ValueError(f"{label}: expected one match, got {len(values)}")
    return values[0]


def delta(source, before, after):
    before, after = before.strip(), after.strip()
    if before == after or after in source:
        return source
    if source.count(before) == 1:
        return source.replace(before, after, 1)
    old, new = before.splitlines(True), after.splitlines(True)
    for kind, a, b, c, d in reversed(difflib.SequenceMatcher(None, old, new, autojunk=False).get_opcodes()):
        if kind == "equal":
            continue
        was, now = "".join(old[a:b]), "".join(new[c:d])
        for n in (3, 2, 1, 0):
            prefix, suffix = "".join(old[max(0,a-n):a]), "".join(old[b:b+n])
            # A generated release can have inline assets adjacent to an editable hunk.
            for left, right in ((prefix,suffix), (prefix,""), ("",suffix)):
                anchor = left + was + right
                if anchor and source.count(anchor) == 1:
                    source = source.replace(anchor, left + now + right, 1)
                    break
            else:
                continue
            break
        else:
            raise ValueError(f"Unmatched source hunk at release line {a+1}: {was[:80]!r}")
    return source


def metadata(script):
    # Atlas bundles the JSON assignment with a portrait table and images[index] references.
    prefix = "window.ARENA_DATA = "
    head, tail = script.split(prefix, 1)
    value, rest = tail.split(";\n", 1)
    raw = re.sub(r'(?<=:)images\[(\d+)\](?=[,}])', r'"@atlas-image-\1"', value)
    return head, json.loads(raw), rest


def changed_strings(before, after):
    if before == after:
        return
    if isinstance(before, dict) and isinstance(after, dict) and before.keys() == after.keys():
        for k in before:
            yield from changed_strings(before[k], after[k])
    elif isinstance(before, list) and isinstance(after, list) and len(before) == len(after):
        for a,b in zip(before, after):
            yield from changed_strings(a,b)
    elif isinstance(before,str) and isinstance(after,str):
        yield before, after
    else:
        raise ValueError("This updater supports text corrections to the bundled guide data.")


def script_path(before, files):
    # A stable export assignment maps a compiled script back to one source file.
    markers = re.findall(r'(?:window|root)\.\w+\s*=(?!=)', before)
    for marker in reversed(markers):
        found = [p for p,t in files.items() if p.endswith(".js") and marker in t]
        if len(found) == 1:
            return found[0]
    return one((p for p,t in files.items() if p.endswith(".js") and t.strip() in before and t.strip()), before[:75])


def styles(html):
    return re.findall(r"<style>(.*?)</style>", html, re.S)


def verify_shell(before, after):
    def shell(html):
        html = re.sub(r"<(script|style)>.*?</\1>\s*", "", html, flags=re.S)
        return re.sub(r"(offline/Arena-Atlas\.html\?v=)[a-f0-9]{12}", r"\1VERSION", html)
    if shell(before) != shell(after):
        raise ValueError("HTML markup outside the script and stylesheet blocks changed.")


def run(args):
    old, new = [p.read_text(encoding="utf-8-sig") for p in (args.baseline_html,args.updated_html)]
    verify_shell(old,new)
    script = r"<script>(.*?)</script>"
    lhs, rhs = [re.findall(script, text, re.S) for text in (old,new)]
    if len(lhs) != len(rhs) or not lhs:
        raise ValueError("Release script count changed. Verify module order.")
    with ZipFile(args.original_zip) as archive:
        names = archive.namelist()
        if len(names) != len(set(names)):
            raise ValueError("Archive contains duplicate member names.")
        files = {p:archive.read(p).decode("utf-8-sig").replace("\r\n","\n")
                 for p in names if "dist" in PurePosixPath(p).parts and p.endswith((".js",".json",".css"))}
        root = one({p[:p.index("dist/")] for p in files},"Editable tree")
        replacements = {}
        for before, after in zip(lhs,rhs):
            if before == after:
                continue
            if "const images = [[" in before and "window.ARENA_DATA = " in before:
                pre_a, data_a, post_a = metadata(before)
                pre_b, data_b, post_b = metadata(after)
                if pre_a != pre_b or post_a != post_b:
                    raise ValueError("Bundled portrait assets or hydration changed.")
                for was, now in changed_strings(data_a,data_b):
                    matched = set()
                    for p,src in files.items():
                        if was in src:
                            files[p] = src.replace(was, now)
                            replacements[p] = files[p].encode()
                            matched.add(p)
                    if not matched:
                        raise ValueError("Missing editable guide text: "+was[:75])
            else:
                p = script_path(before,files)
                try:
                    files[p] = delta(files[p], before, after)
                except ValueError as exc:
                    raise ValueError(f"{p}: {exc}") from exc
                replacements[p] = files[p].encode()
        old_styles, new_styles = styles(old),styles(new)
        if new_styles[:len(old_styles)] != old_styles:
            raise ValueError("Existing inline stylesheets changed.")
        if extra := new_styles[len(old_styles):]:
            p = one((p for p,t in files.items() if p.endswith(".css") and ".trt-portrait" in t),"Trial board CSS")
            replacements[p] = (files[p].rstrip()+"\n\n"+"\n".join(s.strip() for s in extra)+"\n").encode()
        if args.readme:
            replacements[root+"README.md"] = args.readme.read_bytes()
        if args.helper:
            helper_bytes = args.helper.read_bytes()
            with ZipFile(args.helper) as helper:
                contents = {i.filename:helper.read(i) for i in helper.infolist() if not i.is_dir()}
            if "manifest.json" not in contents:
                raise ValueError("Expected unpacked helper files at helper ZIP root.")
            if any(PurePosixPath(p).is_absolute() or ".." in PurePosixPath(p).parts for p in contents):
                raise ValueError("Invalid helper member path.")
            for p in names:
                if p.endswith("arena-atlas-exs-helper.zip"):
                    replacements[p] = helper_bytes
                elif p.endswith("/manifest.json"):
                    manifest = json.loads(archive.read(p))
                    if manifest.get("manifest_version") == 3 and "atlas" in manifest.get("name","").lower():
                        for k,v in contents.items():
                            replacements[p[:-len("manifest.json")] + k] = v
        for entry in args.add or []:
            name, path = entry.split("=",1)
            rel = PurePosixPath(name)
            if rel.is_absolute() or ".." in rel.parts or "\\" in name:
                raise ValueError("Use source-relative POSIX paths for added files.")
            replacements[root+str(rel)] = Path(path).read_bytes()
        if args.updated_zip.resolve() == args.original_zip.resolve():
            raise ValueError("Use a separate output archive path.")
        args.updated_zip.parent.mkdir(parents=True,exist_ok=True)
        fd, tmp = tempfile.mkstemp(suffix=".zip", dir=args.updated_zip.parent)
        os.close(fd)
        try:
            with ZipFile(tmp,"w",compression=ZIP_DEFLATED,compresslevel=9) as target:
                target.comment = archive.comment
                for info in archive.infolist():
                    # zipfile mutates headers: retain the original input information for later reads.
                    material = replacements[info.filename] if info.filename in replacements else archive.read(info)
                    target.writestr(copy.copy(info),material)
                for p in sorted(replacements.keys() - set(names)):
                    info = ZipInfo(p,(1980,1,1,0,0,0))
                    info.create_system = 3
                    info.external_attr = 0o100644 << 16
                    target.writestr(info,replacements[p],compress_type=ZIP_DEFLATED,compresslevel=9)
            with ZipFile(tmp) as check:
                if check.testzip() is not None:
                    raise ValueError("CRC validation failed.")
            os.replace(tmp,args.updated_zip)
        finally:
            Path(tmp).unlink(missing_ok=True)
    print(f"Updated {len(replacements)} files in {args.updated_zip}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("baseline_html","updated_html","original_zip","updated_zip"):
        parser.add_argument(arg,type=Path)
    parser.add_argument("--helper",type=Path)
    parser.add_argument("--readme",type=Path)
    parser.add_argument("--add",action="append",metavar="SOURCE_PATH=LOCAL_FILE")
    run(parser.parse_args())
