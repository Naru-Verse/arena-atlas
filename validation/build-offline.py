"""Build the downloadable offline guide from the same assets as the hosted site."""

import base64
import argparse
import hashlib
import html
import json
import mimetypes
import re
import shutil
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1] / 'dist'
OUTPUT = ROOT / 'offline/Arena-Atlas.html'
RELEASE_BASE = 'https://naru-verse.github.io/arena-atlas/'
MEDIA_TYPES = {
    '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.woff': 'font/woff', '.woff2': 'font/woff2',
}


def local_file(url, base=ROOT):
    parts = urlsplit(url)
    if parts.scheme or parts.netloc or not parts.path or parts.path.startswith('/'):
        raise ValueError(f'Expected an embedded local asset, found {url!r}')
    file = (base / parts.path).resolve()
    if not file.is_relative_to(ROOT) or not file.is_file():
        raise ValueError(f'Asset outside the guide or missing: {url!r}')
    return file


def encode(file):
    mime = MEDIA_TYPES.get(file.suffix.lower()) or mimetypes.guess_type(file)[0]
    if not mime:
        raise ValueError(f'Unknown media type for {file}')
    return mime, base64.b64encode(file.read_bytes()).decode('ascii')


def data_url(file):
    mime, data = encode(file)
    return f'data:{mime};base64,{data}'


def inline_css(file):
    def url(match):
        value = match['url']
        if value.startswith(('data:', '#')):
            return match[0]
        return f'url("{data_url(local_file(value, file.parent))}")'
    css = re.sub(r'''url\((['"]?)(?P<url>.*?)\1\)''', url, file.read_text(encoding='utf-8'))
    if re.search(r'@import\b', css):
        raise ValueError(f'Inline imported stylesheets before bundling {file}')
    return css


def inline_roster(file):
    # Object URLs support full-size originals opening in their own tabs on file://.
    objects = []
    indices = {}

    def image(match):
        asset = local_file(match['url'])
        record = encode(asset)
        if record not in indices:
            indices[record] = len(objects)
            objects.append(record)
        return f'images[{indices[record]}]'

    roster = re.sub(r'"(?P<url>(?:\./)?(?:assets|art)/[^"\\]+)"', image, file.read_text(encoding='utf-8'))
    if not objects:
        raise ValueError('The roster includes no local illustrations')
    return ('(() => {\nconst images = ' + json.dumps(objects, separators=(',', ':')) + '''
      .map(([type, encoded]) => {
        const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
        return URL.createObjectURL(new Blob([bytes], {type}));
      });
    ''' + roster + '\n})();')


def inline_script(file):
    if file == ROOT / 'data/arena.js':
        code = inline_roster(file)
    else:
        # Includes artwork named directly inside HTML templates, such as the cover.
        def asset(match):
            return data_url(local_file(match[0]))
        code = re.sub(r'''(?<![\w/.-])(?:\./)?(?:art|assets)/[\w/.-]+\.(?:webp|svg|jpe?g|png|woff2?)\b''', asset, file.read_text(encoding='utf-8'))
    return '<script>\n' + re.sub(r'</script', r'<\\/script', code, flags=re.I) + '\n</script>'


class Standalone(HTMLParser):
    def __init__(self, *, online=False):
        super().__init__(convert_charrefs=False)
        self.online = online
        self.parts = []
        self.scripts = []
        self.in_external_script = False

    def handle_starttag(self, tag, attrs):
        attr = dict(attrs)
        if tag == 'head':
            release_manifest = RELEASE_BASE + 'release.json'
            connections = ("'self' https://nikke-api.pages.dev " + release_manifest + " " + RELEASE_BASE + "index.html"
                           if self.online else release_manifest + " " + RELEASE_BASE + "offline/Arena-Atlas.html")
            workers = "'self'" if self.online else "'none'"
            images = "'self' blob: data:" if self.online else "blob: data:"
            self.parts.extend([self.get_starttag_text(), '''
  <meta name="referrer" content="no-referrer">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; media-src blob: mediastream:; img-src ''' + images + '; worker-src ' + workers + '; manifest-src ' + workers + '; connect-src ' + connections + '">' ])
            return
        if tag == 'script' and 'src' in attr:
            if 'defer' not in attr or 'async' in attr or attr.get('type') == 'module':
                raise ValueError('Expected an ordered, deferred guide script')
            if self.online or local_file(attr['src']).name != 'install-app.js':
                self.scripts.append(inline_script(local_file(attr['src'])))
            self.in_external_script = True
            return
        if tag == 'html':
            attr['data-edition'] = 'online' if self.online else 'offline'
        elif tag == 'link':
            if attr['rel'] in ('manifest', 'apple-touch-icon') and not self.online:
                return
            if attr['rel'] == 'stylesheet':
                self.parts.extend(['<style>\n', inline_css(local_file(attr['href'])), '\n</style>'])
                return
            if attr['rel'] == 'preload':
                local_file(attr['href'])
                return  # Preloads have no work to do once assets live inside this file.
            if attr['rel'] == 'icon':
                attr['href'] = data_url(local_file(attr['href']))
        elif tag == 'img':
            attr['src'] = data_url(local_file(attr['src']))
        elif tag == 'a' and urlsplit(attr.get('href', '')).path.removeprefix('./') == 'offline/Arena-Atlas.html':
            attr['href'] = './offline/Arena-Atlas.html' if self.online else ''
        else:
            self.parts.append(self.get_starttag_text())
            return
        encoded_attrs = ''.join(' ' + key if value is None else f' {key}="{html.escape(value, quote=True)}"' for key, value in attr.items())
        self.parts.append(f'<{tag}{encoded_attrs}>')

    def handle_endtag(self, tag):
        if tag == 'script' and self.in_external_script:
            self.in_external_script = False
            return
        if tag == 'body':
            # Keep the fonts' redistribution notices with the embedded WOFF files.
            for license_file in sorted((ROOT / 'assets/fonts').glob('OFL-*.txt')):
                self.parts.append('<script type="text/plain" data-font-license="' + license_file.stem + '">' + license_file.read_text(encoding='utf-8') + '</script>')
            self.parts.extend(self.scripts)
        self.parts.append(f'</{tag}>')

    def handle_data(self, data):
        if not self.in_external_script:
            self.parts.append(data)

    def handle_decl(self, decl):
        self.parts.append(f'<!{decl}>')

    def handle_comment(self, data):
        self.parts.append(f'<!--{data}-->')

    def handle_entityref(self, name):
        self.parts.append(f'&{name};')

    def handle_charref(self, name):
        self.parts.append(f'&#{name};')


def bundle(source, path, *, online=False):
    document = Standalone(online=online)
    document.feed(source)
    document.close()
    path.parent.mkdir(parents=True, exist_ok=True)
    output = ''.join(document.parts)
    # Removed deferred script tags leave indented blank lines in the header.
    head, body = output.split('</head>', 1)
    path.write_bytes((re.sub(r'(?m)^[ \t]+$', '', head) + '</head>' + body).encode('utf-8'))


def write_release_manifest(directory):
    """Keep the updater's local build number and both download hashes in one release."""
    numbers = re.findall(r'\bconst LOCAL_BUILD\s*=\s*(\d+)\s*;', (ROOT / 'lab.js').read_text(encoding='utf-8'))
    if len(numbers) != 1:
        raise ValueError('Expected exactly one LOCAL_BUILD in dist/lab.js')
    names = ('index.html', 'offline/Arena-Atlas.html')
    manifest = {'schema': 1, 'build': int(numbers[0]),
                'sha256': {name: hashlib.sha256((directory / name).read_bytes()).hexdigest() for name in names}}
    (directory / 'release.json').write_bytes((json.dumps(manifest, separators=(',', ':')) + '\n').encode('utf-8'))


if __name__ == '__main__':
    from build_pwa import write_worker
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pages-dir', type=Path, help='Also produce the publishable Pages files in this directory.')
    args = parser.parse_args()
    index = ROOT / 'index.html'
    source = index.read_text(encoding='utf-8')
    bundle(source, OUTPUT)

    # Keep repeat visitors on one release when a browser has cached individual assets.
    def versioned(match):
        url = match['url']
        digest = hashlib.sha256(local_file(url).read_bytes()).hexdigest()[:12]
        return f'{match["attribute"]}="{url}?v={digest}"'

    asset_links = r'(?P<attribute>src|href)="(?P<url>(?:\./)?[\w/.-]+\.(?:css|js)|offline/Arena-Atlas\.html)(?:\?v=[0-9a-f]+)?"'
    index.write_bytes(re.sub(asset_links, versioned, source).encode('utf-8'))
    write_worker(ROOT)
    print(f'{OUTPUT.relative_to(ROOT)} · {OUTPUT.stat().st_size:,} bytes')
    if args.pages_dir:
        pages = args.pages_dir.resolve()
        if pages.is_relative_to(ROOT.parent):
            raise SystemExit('Choose a release directory outside the source tree.')
        bundle(source, pages / 'index.html', online=True)
        offline = pages / 'offline' / OUTPUT.name
        offline.parent.mkdir(parents=True, exist_ok=True)
        offline.write_bytes(OUTPUT.read_bytes())
        for name in ('manifest.webmanifest','atlas-192.png','atlas-512.png'):
            shutil.copyfile(ROOT / name, pages / name)
        helper = ROOT.parent / 'companion-helper'
        if not (helper / 'manifest.json').is_file():
            raise SystemExit('Missing the Arena EX-S desktop helper manifest.')
        helper_files = sorted(p for p in helper.rglob('*') if p.is_file()
                              and not any(part.startswith('.') for part in p.relative_to(helper).parts))
        with ZipFile(pages / 'arena-atlas-exs-helper.zip', 'w', compression=ZIP_DEFLATED) as archive:
            for path in helper_files:
                if 'tests' not in path.relative_to(helper).parts and path.suffix in ('.js', '.json', '.html', '.css', '.md', '.png', '.svg'):
                    entry = ZipInfo(path.relative_to(helper).as_posix(), (1980, 1, 1, 0, 0, 0))
                    entry.create_system = 3
                    entry.external_attr = 0o100644 << 16
                    archive.writestr(entry, path.read_bytes(), compress_type=ZIP_DEFLATED)
        write_release_manifest(pages)
        write_worker(pages)
        with ZipFile(pages / 'arena-atlas-source.zip', 'w', compression=ZIP_DEFLATED) as archive:
            for path in sorted(ROOT.rglob('*')):
                if path.is_file():
                    archive.write(path, path.relative_to(ROOT.parent))
            for path in sorted((ROOT.parent / 'scripts').glob('*')):
                if path.suffix in ('.py', '.mjs', '.cjs') or path.match('season-*-observations.json'):
                    archive.write(path, 'scripts/' + path.name)
            for path in sorted((ROOT.parent / 'tests').iterdir()):
                if path.suffix in ('.cjs', '.py'):
                    archive.write(path, 'tests/' + path.name)
            for path in helper_files:
                archive.write(path, path.relative_to(ROOT.parent))
            archive.write(ROOT.parent / 'README.md', 'README.md')
        (pages / 'README.md').write_bytes((ROOT.parent / 'README.md').read_bytes())

