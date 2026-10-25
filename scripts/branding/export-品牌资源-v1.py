"""Crop and resize real generated brand artwork without redrawing it."""

import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image


def fitted(source, size, margin):
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    content = source.copy()
    content.thumbnail((size - 2 * margin, size - 2 * margin), Image.Resampling.LANCZOS)
    canvas.alpha_composite(content, ((size - content.width) // 2, (size - content.height) // 2))
    return canvas


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--icon-bottom', type=int, required=True)
    args = parser.parse_args()
    source = Image.open(args.source).convert('RGBA')
    if not 0 < args.icon_bottom < source.height:
        raise ValueError('icon-bottom must be inside the source canvas')
    args.out.mkdir(parents=True, exist_ok=False)
    # Remove only nearly invisible matte residue; keep all visible generated art.
    source.putalpha(source.getchannel('A').point(lambda a: 0 if a < 16 else a))
    full = source.crop(source.getchannel('A').getbbox())
    icon = source.crop((0, 0, source.width, args.icon_bottom))
    icon = icon.crop(icon.getchannel('A').getbbox())
    written = []

    def save(image, name):
        path = args.out / name
        image.save(path, format='PNG', optimize=True)
        written.append({'file': name, 'width': image.width, 'height': image.height,
                        'alpha_range': image.convert('RGBA').getchannel('A').getextrema()})

    logo = fitted(full, 1024, 104)
    save(logo, 'codex2m-渐变手机Logo-v1.png')
    for size in (1024, 512, 192):
        save(fitted(icon, size, round(size * 0.12)), f'codex2m-手机图标-{size}-v1.png')
    preview = Image.new('RGBA', logo.size, 'white')
    preview.alpha_composite(logo)
    save(preview.convert('RGB'), 'codex2m-白底预览-v1.png')
    manifest = {
        'source_sha256': hashlib.sha256(args.source.read_bytes()).hexdigest(),
        'source_size': list(source.size),
        'icon_crop_bottom': args.icon_bottom,
        'processing': ['Remove alpha values below 16', 'Crop visible bounding boxes',
                       'Resize using Lanczos and add safe margins', 'Composite white preview'],
        'files': written,
    }
    (args.out / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(manifest, ensure_ascii=True, indent=2))


if __name__ == '__main__':
    main()
