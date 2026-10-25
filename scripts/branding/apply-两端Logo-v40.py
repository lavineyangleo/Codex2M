"""Apply only the user's approved v2 PNGs to Android and the web; never regenerate the artwork."""
from pathlib import Path
import hashlib
import json
import shutil
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'assets/branding/codex2m/v2/deliverables'
WEB = ROOT / 'apps/web/public/pwa'
ANDROID = ROOT / 'apps/mobile-web-socks/app/src/main/res'
WEB.mkdir(parents=True, exist_ok=True)
image = Image.open(SOURCE / 'Codex2M-屏内字标-1024-v2.png').convert('RGBA')
assert image.size == (1024, 1024) and image.getextrema()[3] == (0, 255)

for size in (192, 512):
    shutil.copyfile(SOURCE / f'Codex2M-屏内字标-{size}-v2.png', WEB / f'icon-{size}-v2.png')
shutil.copyfile(SOURCE / 'Codex2M-屏内字标-512-v2.png', WEB / 'codex2m-logo-v2.png')
image.resize((180, 180), Image.Resampling.LANCZOS).save(WEB / 'apple-touch-icon-v2.png')
image.save(WEB / 'favicon-v2.ico', sizes=[(16, 16), (32, 32), (48, 48)])

art = image.crop(image.getbbox())

def safe_icon(size, content_size, background):
    canvas = Image.new('RGBA', (size, size), background)
    content = art.copy()
    content.thumbnail((content_size, content_size), Image.Resampling.LANCZOS)
    canvas.alpha_composite(content, ((size - content.width) // 2, (size - content.height) // 2))
    return canvas

# A square within the central circle survives both round and squircle masks.
safe_icon(512, 280, '#fafbf9').save(WEB / 'icon-maskable-v2.png')
for density, size in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
    target = ANDROID / f'mipmap-{density}'
    target.mkdir(parents=True, exist_ok=True)
    image.resize((size, size), Image.Resampling.LANCZOS).save(target / 'ic_launcher.png')
drawable = ANDROID / 'drawable-nodpi'
drawable.mkdir(parents=True, exist_ok=True)
# Adaptive icons expose a central 72dp mask inside a 108dp viewport; keep artwork in the safe zone.
safe_icon(432, 180, (0, 0, 0, 0)).save(drawable / 'ic_launcher_foreground_v2.png')
shutil.copyfile(SOURCE / 'Codex2M-屏内字标-512-v2.png', drawable / 'brand_logo_v2.png')

report = {'source': 'assets/branding/codex2m/v2/deliverables', 'generatedNewArtwork': False,
          'sourceSha256': hashlib.sha256((SOURCE / 'Codex2M-屏内字标-1024-v2.png').read_bytes()).hexdigest(),
          'webLogoMatchesApproved512': (WEB / 'codex2m-logo-v2.png').read_bytes() == (SOURCE / 'Codex2M-屏内字标-512-v2.png').read_bytes(),
          'androidLogoMatchesApproved512': (drawable / 'brand_logo_v2.png').read_bytes() == (SOURCE / 'Codex2M-屏内字标-512-v2.png').read_bytes()}
output = ROOT / '.codexbridge/android/verification-v40'
output.mkdir(parents=True, exist_ok=True)
(output / 'branding-source-v40.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(report, ensure_ascii=True, indent=2))
