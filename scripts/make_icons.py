"""Draws the app icons (five lines and a note head). Needs Pillow."""
from PIL import Image, ImageDraw

for size in (192, 512):
    s = size / 512
    img = Image.new('RGB', (size, size), 'black')
    d = ImageDraw.Draw(img)
    for i in range(5):
        y = (166 + i * 45) * s
        d.line([(100 * s, y), (412 * s, y)], fill='white', width=max(2, round(9 * s)))
    d.ellipse([220 * s, 234 * s, 296 * s, 278 * s], fill='#8ab8ff')
    d.line([(292 * s, 252 * s), (292 * s, 120 * s)], fill='#8ab8ff', width=max(2, round(11 * s)))
    img.save(f'public/icon-{size}.png')
