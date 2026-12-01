"""Reproduce the two validated editions in a checkout of the recorded revision."""
import base64
import gzip
import hashlib
import json
from pathlib import Path
import subprocess
import sys

root=Path.cwd()
files=json.loads(gzip.decompress(base64.b64decode((root/'validation/pages.b64').read_bytes())))
def git_blob(data):
    return hashlib.sha1(f'blob {len(data)}\0'.encode()+data).hexdigest()

for name,before,after,offsets in files['editions']:
    path=root/name
    data=path.read_bytes()
    if git_blob(data)!=before:
        raise ValueError(f'Unexpected revision of {name}')
    lines=data.decode().split('\n')
    for (a,b),insert in reversed(list(zip(offsets,files['insertions']))):
        lines[a:b]=insert
    output='\n'.join(lines).encode()
    if git_blob(output)!=after:
        raise ValueError(f'Incorrect output for {name}')
    if name=='index.html':
        (root/'validation/baseline.html').write_bytes(data)
    path.write_bytes(output)
subprocess.run([sys.executable,'validation/rebuild-source.py','validation/baseline.html','index.html',
                'arena-atlas-source.zip','validation/source.zip','--helper','arena-atlas-exs-helper.zip',
                '--readme','README.md'],check=True)
(root/'validation/source.zip').replace(root/'arena-atlas-source.zip')
