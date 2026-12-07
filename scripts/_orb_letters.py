import io
import math
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

root = Path(r"C:\Users\kwonh\dahae")
raw = subprocess.check_output(["git", "show", "115fa20:public/icon-512x512.png"], cwd=root)
image = Image.open(io.BytesIO(raw)).convert("RGBA")
pixels = image.load()
width, height = image.size
cx, cy = 255, 147

buckets = {}
for y in range(height):
    for x in range(width):
        r, g, b, _ = pixels[x, y]
        if r >= 110:
            continue
        rad = int(math.hypot(x - cx, y - cy))
        slot = buckets.setdefault(rad, [0, 0, 0, 0])
        slot[0] += r
        slot[1] += g
        slot[2] += b
        slot[3] += 1

profile = {}
for rad, (sr, sg, sb, count) in buckets.items():
    if count:
        profile[rad] = (sr // count, sg // count, sb // count)

def orb_color(x, y):
    rad = int(math.hypot(x - cx, y - cy))
    if rad in profile:
        return profile[rad]
    for step in range(1, 12):
        if rad - step in profile:
            return profile[rad - step]
        if rad + step in profile:
            return profile[rad + step]
    return pixels[x, y][:3]

clean = image.copy()
clean_px = clean.load()
for y in range(height):
    for x in range(width):
        r, g, b, _ = pixels[x, y]
        target = orb_color(x, y)
        drift = abs(r - target[0]) + abs(g - target[1]) + abs(b - target[2])
        if r > 105 or drift > 70:
            clean_px[x, y] = (*target, 255)

font = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 92)
word = "OBRA"
tracking = 14
probe = ImageDraw.Draw(Image.new("RGB", (8, 8)))
glyph_widths = []
for char in word:
    box = probe.textbbox((0, 0), char, font=font)
    glyph_widths.append(box[2] - box[0])
text_w = sum(glyph_widths) + tracking * (len(word) - 1)
x0 = (width - text_w) // 2
y0 = 206

ink = Image.new("L", (width, height), 0)
pen = ImageDraw.Draw(ink)
cursor = x0
for char, glyph_w in zip(word, glyph_widths):
    box = pen.textbbox((0, 0), char, font=font)
    pen.text((cursor - box[0], y0), char, font=font, fill=255)
    cursor += glyph_w + tracking

def metal(x, y):
    t = max(0.0, min(1.0, (x - 60) / 390))
    left = (208, 214, 218)
    right = (178, 230, 216)
    color = [left[i] * (1 - t) + right[i] * t for i in range(3)]
    highlight = max(0.0, 1 - abs((y - y0) - 28) / 70)
    return tuple(max(0, min(255, round(color[i] + highlight * 22))) for i in range(3))

shadow = ink.filter(ImageFilter.GaussianBlur(1.2))
shadow_rgba = Image.new("RGBA", (width, height), (0, 0, 0, 0))
shadow_px = shadow_rgba.load()
shadow_ink = shadow.load()
for y in range(2, height):
    for x in range(width):
        cover = shadow_ink[x, y - 2]
        if cover:
            shadow_px[x, y] = (6, 24, 22, min(160, cover))

colored = Image.new("RGBA", (width, height), (0, 0, 0, 0))
colored_px = colored.load()
ink_px = ink.load()
for y in range(height):
    for x in range(width):
        cover = ink_px[x, y]
        if cover:
            colored_px[x, y] = (*metal(x, y), cover)

final = Image.alpha_composite(clean, shadow_rgba)
final = Image.alpha_composite(final, colored)

public = root / "public"
final.save(public / "icon-512x512.png", optimize=True)
final.save(public / "icon-512.png", optimize=True)
final.save(public / "icon-maskable-512.png", optimize=True)
final.save(root / "app" / "icon.png", optimize=True)
final.resize((192, 192), Image.Resampling.LANCZOS).save(public / "icon-192x192.png", optimize=True)
final.resize((192, 192), Image.Resampling.LANCZOS).save(public / "icon-192.png", optimize=True)
final.resize((180, 180), Image.Resampling.LANCZOS).save(public / "apple-touch-icon.png", optimize=True)
icon_32 = final.resize((32, 32), Image.Resampling.LANCZOS)
icon_32.save(
    public / "favicon.ico",
    sizes=[(16, 16), (32, 32), (48, 48)],
    append_images=[
        final.resize((16, 16), Image.Resampling.LANCZOS),
        final.resize((48, 48), Image.Resampling.LANCZOS),
    ],
)
final.resize((360, 360), Image.Resampling.LANCZOS).convert("RGB").save(
    Path(r"C:\Users\kwonh\AppData\Local\Temp\obra-fixed-preview.jpg"),
    quality=92,
)
clean.resize((360, 360), Image.Resampling.LANCZOS).convert("RGB").save(
    Path(r"C:\Users\kwonh\AppData\Local\Temp\obra-clean-preview.jpg"),
    quality=92,
)
print("text_w", text_w)
