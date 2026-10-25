"""Render the existing CodexBridge code-mark as installation icons (no external assets)."""
from pathlib import Path
from PIL import Image, ImageDraw

output = Path(__file__).resolve().parents[2] / "apps/web/public/pwa"
output.mkdir(parents=True, exist_ok=True)
for name, size in [("icon-192-v1.png", 192), ("icon-512-v1.png", 512), ("icon-maskable-v1.png", 512), ("apple-touch-icon-v1.png", 180)]:
    scale = 4
    image = Image.new("RGB", (size * scale, size * scale), "#315b46")
    draw = ImageDraw.Draw(image)
    # Entire mark sits inside the central safe zone, including circular Android masks.
    for points in [[(.38, .34), (.24, .50), (.38, .66)], [(.62, .34), (.76, .50), (.62, .66)], [(.55, .29), (.45, .71)]]:
        xy = [(round(x * size * scale), round(y * size * scale)) for x, y in points]
        width = round(.038 * size * scale)
        draw.line(xy, fill="#f5f8f3", width=width, joint="curve")
        for x, y in xy:
            r = width / 2
            draw.ellipse((x-r, y-r, x+r, y+r), fill="#f5f8f3")
    image.resize((size, size), Image.Resampling.LANCZOS).save(output / name)
    print(name, size)
