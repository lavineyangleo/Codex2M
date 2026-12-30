"""Build the Windows companion using a strict runtime allowlist, never a repository snapshot."""
from pathlib import Path
import argparse
import datetime
import hashlib
import json
import os
import shutil
import subprocess
import zipfile
import urllib.request
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / '.codexbridge/desktop'
parser = argparse.ArgumentParser()
parser.add_argument('--reuse-stage', type=Path)
args = parser.parse_args()
WORK.mkdir(parents=True, exist_ok=True)
stage = args.reuse_stage.resolve() if args.reuse_stage else WORK / ('stage-v234-' + datetime.datetime.now().strftime('%Y%m%d-%H%M%S'))
assert stage.is_relative_to(WORK.resolve()) and stage != WORK.resolve()
stage.mkdir(parents=True, exist_ok=True)
runtime = stage / 'runtime'
standalone = ROOT / 'apps/web/.next-desktop-v60/standalone/apps/web'
assert (standalone / 'server.js').is_file(), 'Build Next with CODEX2M_DESKTOP_BUNDLE=1 first'
csc = Path(os.environ['WINDIR']) / 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'

def copy_tree(source, target):
    def ignored(folder, names):
        return [n for n in names if n in ('.git', '.codexbridge', '.codex2m-attachments', '.pnpm', '.cache', 'ffmpeg-static', 'ffprobe-static', 'test', 'tests', '__tests__', '.bin', '@types')
                or n.startswith('.env') or n.endswith(('.tsbuildinfo', '.log', '.nft.json'))]
    shutil.copytree(source, target, dirs_exist_ok=True, ignore=ignored)


def make_next_relocatable(web):
    """Use identical module IDs in Next's manifest and server chunks on any build host."""
    root = str(ROOT)
    # Next also nests stringified client references in generated error messages.
    variants = {ROOT.as_posix(), quote(root, safe='')}
    for ascii_only in (False, True):
        escaped = root
        for _ in range(2):
            escaped = json.dumps(escaped, ensure_ascii=ascii_only)[1:-1]
            variants.add(escaped)
    # Client module IDs are opaque strings; file URLs are evaluated by server code.
    for asset in (web / '.next-desktop-v60').rglob('*'):
        if asset.suffix not in ('.js', '.json', '.mjs') or not asset.is_file():
            continue
        text = asset.read_text(encoding='utf-8')
        updated = text
        for value in sorted(variants, key=len, reverse=True):
            updated = updated.replace(value, '.')
        if text != updated:
            asset.write_text(updated, encoding='utf-8')
        if ROOT.as_uri() in updated or quote(ROOT.as_posix()) in updated:
            raise ValueError('Unexpected build path in ' + str(asset.relative_to(web)))

if not args.reuse_stage:
    web = runtime / 'apps/web'
    web.mkdir(parents=True)
    for name in ('server.js', 'package.json'):
        shutil.copy2(standalone / name, web / name)
    for name in ('node_modules', '.next-desktop-v60'):
        copy_tree(standalone / name, web / name)
    copy_tree(ROOT / 'apps/web/.next-desktop-v60/static', web / '.next-desktop-v60/static')
    copy_tree(ROOT / 'apps/web/public', web / 'public')
    for name in ('server', 'lib'):
        copy_tree(ROOT / 'apps/web' / name, web / name)
    for name in ('src', 'node_modules'):
        copy_tree(ROOT / name, runtime / name)
    for package in (ROOT / 'packages').iterdir():
        if not package.is_dir() or not (package / 'src').is_dir(): continue
        copy_tree(package / 'src', runtime / 'packages' / package.name / 'src')
        if (package / 'package.json').exists(): shutil.copy2(package / 'package.json', runtime / 'packages' / package.name / 'package.json')
    shutil.copy2(ROOT / 'package.json', runtime / 'package.json')
    (runtime / 'config').mkdir(exist_ok=True)
    shutil.copy2(ROOT / 'config/product-release-产品发布信息-v1.json', runtime / 'config/product-release-产品发布信息-v1.json')
    node = Path(shutil.which('node'))
    shutil.copy2(node, runtime / 'node.exe')
    # Keep the generated standalone server relocatable rather than retaining build-host paths.
    server = web / 'server.js'
    text = server.read_text(encoding='utf-8')
    lines = text.splitlines()
    for i, line in enumerate(lines):
        if line.startswith('const nextConfig = '):
            config = json.loads(line[len('const nextConfig = '):])
            config.pop('repoRoot', None)
            config.pop('outputFileTracingRoot', None)
            config.get('turbopack', {}).pop('root', None)
            lines[i] = 'const nextConfig = ' + json.dumps(config, ensure_ascii=True, separators=(',', ':'))
    server.write_text('\n'.join(lines) + '\n', encoding='utf-8')
    make_next_relocatable(web)
    thirdparty = stage / 'ThirdParty'
    thirdparty.mkdir(exist_ok=True)

thirdparty = stage / 'ThirdParty'
thirdparty.mkdir(exist_ok=True)
# Reuse only the license of a byte-identical bundled Node runtime.
node_version = subprocess.check_output([str(runtime / 'node.exe'), '--version'], text=True).strip()
license_url = f'https://raw.githubusercontent.com/nodejs/node/{node_version}/LICENSE'
for previous in WORK.glob('stage-v*-*/ThirdParty/Node-LICENSE.txt'):
    previous_node = previous.parent.parent / 'runtime/node.exe'
    if previous.parent == thirdparty or not previous_node.exists(): continue
    source_note = previous.parent / 'Node-source.txt'
    if not source_note.is_file() or source_note.read_text(encoding='utf-8').strip() != license_url: continue
    if previous.stat().st_size <= 10000 or b'Node.js' not in previous.read_bytes(): continue
    if hashlib.sha256(previous_node.read_bytes()).digest() == hashlib.sha256((runtime / 'node.exe').read_bytes()).digest():
        shutil.copy2(previous, thirdparty / 'Node-LICENSE.txt')
        shutil.copy2(source_note, thirdparty / 'Node-source.txt')
        break
if not (thirdparty / 'Node-LICENSE.txt').exists():
    with urllib.request.urlopen(license_url, timeout=30) as response: license_text = response.read()
    assert len(license_text) > 10000 and b'Node.js' in license_text
    (thirdparty / 'Node-LICENSE.txt').write_bytes(license_text)
    (thirdparty / 'Node-source.txt').write_text(license_url + '\n', encoding='utf-8')

shutil.copy2(ROOT / 'apps/web/public/pwa/favicon-v2.ico', stage / 'codex2m.ico')
shutil.copy2(ROOT / 'apps/web/public/pwa/icon-192-v2.png', stage / 'logo.png')
readme = ROOT / 'apps/desktop-windows/README-电脑安装-v60.md'
if readme.exists(): shutil.copy2(readme, stage / '使用说明.md')

references = ['System.dll', 'System.Core.dll', 'System.Drawing.dll', 'System.Windows.Forms.dll', 'System.Web.Extensions.dll', 'System.Security.dll', 'System.IO.Compression.dll', 'System.IO.Compression.FileSystem.dll']
def compile_cs(output, sources, resource=None):
    command = [str(csc), '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/utf8output', '/out:' + str(output), '/win32icon:' + str(stage / 'codex2m.ico')]
    command += ['/reference:' + ref for ref in references]
    if resource: command.append('/resource:' + str(resource) + ',payload.zip')
    command += [str(p) for p in sources]
    result = subprocess.run(command, capture_output=True, encoding='utf-8', errors='replace')
    print(result.stdout, flush=True)
    if result.returncode: raise RuntimeError(result.stderr or 'C# compilation failed')

shutil.copy2(WORK / 'dependencies/cloudflared.exe', runtime / 'cloudflared.exe')
shutil.copy2(WORK / 'dependencies/cloudflared-LICENSE.txt', thirdparty / 'cloudflared-LICENSE.txt')
shutil.copy2(WORK / 'dependencies/cloudflared-source.txt', thirdparty / 'cloudflared-source.txt')

# Next bundles client code without the license files from its source packages.
for notice in ('LICENSE', 'THIRD_PARTY_NOTICES.md'):
    shutil.copy2(ROOT / notice, thirdparty / notice)

def collect_web_notices():
    modules = ROOT / 'apps/web/node_modules'
    direct = json.loads((modules.parent / 'package.json').read_text(encoding='utf-8'))['dependencies']
    found = set()
    notices = []
    for manifest in sorted(modules.rglob('package.json')):
        folder = manifest.parent
        if folder.parent.name != 'node_modules' and not (folder.parent.name.startswith('@') and folder.parent.parent.name == 'node_modules'):
            continue
        if not folder.resolve().is_relative_to(modules.resolve()):
            raise ValueError('Web dependencies must use the hoisted install described in README')
        pkg = json.loads(manifest.read_text(encoding='utf-8-sig'))
        for file in sorted(folder.iterdir()):
            if file.stem.upper() not in ('LICENSE', 'LICENCE', 'LICENSE-MPL', 'COPYING', 'NOTICE') or not file.is_file():
                continue
            if file.is_symlink() or file.stat().st_size > 1024 * 1024:
                raise ValueError('Unexpected web license file: ' + str(file.relative_to(modules)))
            label = pkg['name'] + '@' + pkg['version'] + ' / ' + file.name
            notices.append(label + '\n' + file.read_text(encoding='utf-8-sig').strip())
            if file.stem.upper() != 'NOTICE':
                found.add(pkg['name'])
    missing = set(direct) - found
    if missing:
        raise ValueError('Missing web dependency licenses: ' + ', '.join(sorted(missing)))
    (thirdparty / 'web-licenses.txt').write_text('\n\n'.join(notices) + '\n', encoding='utf-8')

collect_web_notices()

service_dir = runtime / 'scripts/service'

service_dir.mkdir(parents=True, exist_ok=True)
for script in ('connect-桌面共享连接-v234.ps1', 'shared-desktop-共享会话-v229.cjs', 'probe-共享连接-v234.cjs', 'persist-共享启动-v235.ps1', 'launch-共享桌面-v235.ps1'):
    shutil.copy2(ROOT / 'scripts/service' / script, service_dir / script)
sources = [p for group in ('Core', 'Services', 'UI') for p in (ROOT / 'apps/desktop-windows' / group).glob('*.cs')]
papers = runtime / 'scripts/papers'
papers.mkdir(parents=True, exist_ok=True)
shutil.copy2(ROOT / 'scripts/papers/download-本机论文-v247.py', papers)
compile_cs(stage / 'Codex2M.exe', sources)
installer_sources = list((ROOT / 'apps/desktop-windows/Installer').glob('*.cs'))
compile_cs(stage / 'Uninstall.exe', installer_sources)

# Exact sensitive values are checked without logging them; only runtime allowlisted paths are packaged.
secrets = []
public_metadata = json.loads((ROOT / 'config/product-release-产品发布信息-v1.json').read_text(encoding='utf-8'))
public_identifiers = {public_metadata[k] for k in ('productName', 'authorDisplayName', 'authorGithubUrl', 'repositoryUrl', 'releaseVersion')}
env = ROOT / 'apps/web/.env.local'
if env.exists():
    for line in env.read_text(encoding='utf-8-sig').splitlines():
        if '=' not in line: continue
        key, value = line.split('=', 1)
        if any(word in key.upper() for word in ('PASSWORD', 'SECRET', 'TOKEN', 'API_KEY')):
            value = value.strip().strip('\"\'')
            # Public product/author text remains public even if an operator reused
            # it as a local password. The credential configuration itself is never copied.
            if len(value) >= 8 and value not in public_identifiers: secrets.append(value.encode())
for name in ('password.txt',):
    file = ROOT / '.codexbridge/android/signing' / name
    if file.exists(): secrets.append(file.read_bytes().strip())
files = list(p for p in stage.rglob('*') if p.is_file())
build_paths = set()
for location in (ROOT, Path.home()):
    for variant in (str(location), location.as_posix(), location.as_uri(), quote(str(location), safe=''), quote(location.as_posix())):
        for _ in range(3):
            build_paths.add(variant.encode('utf-8'))
            variant = json.dumps(variant, ensure_ascii=False)[1:-1]
for file in files:
    parts = file.relative_to(stage).parts
    assert not any(p in ('.codexbridge', '.codex2m-attachments', '.git', 'known_hosts') or p.startswith('.env') for p in parts), str(file)
    assert file.suffix.lower() not in ('.jks', '.keystore', '.sqlite', '.sqlite-wal', '.p12', '.pfx', '.pem', '.key', '.db'), str(file)
    data = file.read_bytes()
    if any(value in data for value in build_paths):
        raise ValueError('Build-host path found in ' + str(file.relative_to(stage)))
    assert not any(secret in data for secret in secrets if secret), 'Credential found in staged payload: ' + str(file.relative_to(stage))

zip_path = WORK / 'payload-v60.zip'
with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for file in files: archive.write(file, file.relative_to(stage).as_posix())
artifacts = WORK / 'artifacts'; artifacts.mkdir(exist_ok=True)
output = artifacts / ('Codex2M-Setup-' + public_metadata['releaseVersion'] + '-build234.exe')
compile_cs(output, installer_sources, zip_path)
digest = hashlib.sha256(output.read_bytes()).hexdigest()
manifest = dict(schemaVersion=1, productId='codex2m.desktop', version=public_metadata['releaseVersion'], build=234, file=output.name, size=output.stat().st_size, sha256=digest)
(artifacts / 'latest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
(WORK / 'build-v234.json').write_text(json.dumps(dict(stage=str(stage), manifest=manifest, files=len(files), credentialScan='passed'), indent=2), encoding='utf-8')
print(json.dumps(dict(stage=str(stage), artifact=str(output), files=len(files), size=manifest['size'], sha256=digest, credentialScan='passed'), ensure_ascii=False), flush=True)
