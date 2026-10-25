"""Export verified edited artwork as transparent app icons and a preview."""

import argparse
import hashlib
import json

from pathlib import Path
from PIL import Image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    image = Image.open(args.source).convert('RGBA')
    args.out.mkdir(parents=True, exist_ok=False)
    image.putalpha(image.getchannel('A').point(lambda value: 0 if value < 16 else value))
    outputs = []
    for size in (1024, 512, 192):
        icon = image.resize((size, size), Image.Resampling.LANCZOS)
        target = args.out / f'Codex2M-屏内字标-{size}-v2.png'
        icon.save(target, optimize=True)
        outputs.append({'file': target.name, 'size': list(icon.size),
                        'alpha_range': icon.getchannel('A').getextrema()})
        if size == 1024:
            preview = Image.new('RGBA', icon.size, 'white')
            preview.alpha_composite(icon)
            preview.convert('RGB').save(args.out / 'Codex2M-屏内字标预览-v2.png', optimize=True)
    manifest = {
        'source_sha256': hashlib.sha256(args.source.read_bytes()).hexdigest(),
        'source_size': list(image.size),
        'processing': ['Clear alpha below 16', 'Resize with Lanczos', 'Composite white preview'],
        'files': outputs,
    }
    (args.out / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(manifest, ensure_ascii=True, indent=2))


if __name__ == '__main__':
    main()
