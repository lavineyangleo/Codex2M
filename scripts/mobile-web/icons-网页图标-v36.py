"""Reuse the user's existing transparent logo; do not generate a new brand."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[2]
source = root / 'apps/mobile-easytier/public/brand/codex2m-透明Logo-v1.png'
resources = root / 'apps/mobile-web-socks/app/src/main/res'
with Image.open(source).convert('RGBA') as original:
    for density, size in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
        target = resources / f'mipmap-{density}'
        target.mkdir(parents=True, exist_ok=True)
        icon = Image.new('RGBA', (size, size))
        content = original.copy()
        content.thumbnail((size, size), Image.Resampling.LANCZOS)
        icon.alpha_composite(content, ((size-content.width)//2, (size-content.height)//2))
        icon.save(target / 'ic_launcher.png')
print('Existing transparent logo resized for five Android launcher densities.')
