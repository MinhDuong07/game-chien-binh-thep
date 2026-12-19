#!/usr/bin/env python3
"""Emblem vật phẩm vũ khí: khiên đỏ + cánh bạc + chữ cái lớn rõ ràng.
Chữ R/M/S/L/F/B/H vẽ thẳng vào texture (trước đây chữ trắng 15px đè lên
viên nang trắng nên không nhìn thấy). Kiểu huy hiệu chim ưng gốc tự vẽ."""
from PIL import Image, ImageDraw, ImageFont
import os
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets')
LETTERS = ['R', 'M', 'S', 'L', 'F', 'B', 'H']
COLORS = {'R': '#ff4040', 'M': '#ffb428', 'S': '#ff7a1a', 'L': '#3fd2ff',
          'F': '#ff5a3c', 'B': '#6ef3ff', 'H': '#ffd94d'}

def font(size):
    for p in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
              '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf']:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

def emblem(letter, w=48, h=44):
    img = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx, cy = w // 2, h // 2
    # cánh bạc hai bên (huy hiệu)
    for s in (-1, 1):
        for i in range(3):
            y = cy - 8 + i * 7
            d.polygon([(cx + s * 7, y), (cx + s * (w // 2 - 1), y - 6 + i * 2),
                       (cx + s * (w // 2 - 4), y + 3), (cx + s * 7, y + 5)],
                      fill=(196, 208, 220, 255), outline=(70, 84, 98, 255))
    # khiên đỏ
    d.polygon([(cx - 13, cy - 16), (cx + 13, cy - 16), (cx + 13, cy + 4),
               (cx, cy + 18), (cx - 13, cy + 4)],
              fill=(198, 26, 34, 255), outline=(255, 235, 220, 255))
    d.polygon([(cx - 13, cy - 16), (cx + 13, cy - 16), (cx + 13, cy - 9),
               (cx - 13, cy - 9)], fill=(255, 122, 122, 255))
    f = font(24)
    d.text((cx, cy + 1), letter, font=f, anchor='mm',
           fill=COLORS[letter], stroke_width=2, stroke_fill=(40, 6, 8, 255))
    # đốm sáng
    d.ellipse([cx - 10, cy - 14, cx - 4, cy - 10], fill=(255, 255, 255, 160))
    return img

for L in LETTERS:
    emblem(L).save(os.path.join(OUT, f'pickup_{L}.png'))
    # capsule bay: thân carrier cũ + emblem chữ ở giữa để biết trước vật phẩm
    car = Image.open(os.path.join(OUT, 'carrier.png')).convert('RGBA')
    em = emblem(L).resize((32, 29), Image.NEAREST)
    car.alpha_composite(em, ((car.width - 32) // 2, (car.height - 29) // 2 - 3))
    car.save(os.path.join(OUT, f'carrier_{L}.png'))
print('ok', LETTERS)
