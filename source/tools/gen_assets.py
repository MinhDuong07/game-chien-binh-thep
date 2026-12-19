#!/usr/bin/env python3
"""Sinh toàn bộ assets gốc cho CHIẾN BINH THÉP v2 (Phaser).
Pixel-art vẽ bằng PIL: sprite sheet nhân vật/địch/boss, tileset,
background parallax 5 màn, hiệu ứng và âm thanh tổng hợp.
Chạy: python3 tools/gen_assets.py  ->  public/assets/
"""
import math, os, random, struct, wave
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "assets")
os.makedirs(OUT, exist_ok=True)
rng = random.Random(20261219)

def save(img, name, quantize=0):
    p = os.path.join(OUT, name)
    if quantize and img.mode == "RGBA":
        img = img.quantize(colors=quantize, method=Image.FASTOCTREE).convert("RGBA")
    img.save(p, optimize=True)
    print(name, img.size, os.path.getsize(p) // 1024, "KB")

def C(hexs, a=255):
    h = hexs.lstrip("#"); return (int(h[0:2],16), int(h[2:4],16), int(h[4:6],16), a)

def shade(col, f):
    return tuple(max(0, min(255, int(c*f))) for c in col[:3]) + (col[3],)

class P:  # painter tiện ích
    def __init__(self, w, h):
        self.img = Image.new("RGBA", (w, h), (0,0,0,0)); self.d = ImageDraw.Draw(self.img)
    def r(self, x, y, w, h, c): self.d.rectangle([x, y, x+w-1, y+h-1], fill=c)
    def e(self, x, y, rx, ry, c): self.d.ellipse([x-rx, y-ry, x+rx, y+ry], fill=c)
    def poly(self, pts, c): self.d.polygon(pts, fill=c)
    def line(self, pts, c, w=3): self.d.line(pts, fill=c, width=w, joint="curve")
    def limb(self, x1, y1, x2, y2, w, c):
        self.line([(x1,y1),(x2,y2)], C("#10150f"), w+3)
        self.line([(x1,y1),(x2,y2)], c, w)
    def speckle(self, x, y, w, h, colors, n, s=2):
        for _ in range(n):
            self.r(x+rng.random()*w, y+rng.random()*h, s, s, rng.choice(colors))

# ---------------------------------------------------------------- nhân vật
SKIN, SKIN_D = C("#f2b183"), C("#cf8757")
def draw_soldier(p, ox, oy, suit, suit_d, suit_l, band, legs, lean=0, gear="band",
                 prone=False, dead=False, phase=0):
    """Nhân vật cao ~62px, gốc (ox,oy) tại giữa bàn chân. legs=[(kx,ky,fx,fy)x2]"""
    d = p.d
    if prone:
        p.limb(ox-6, oy-8, ox-30, oy-5, 9, suit_d); p.limb(ox-4, oy-13, ox-27, oy-13, 9, suit)
        p.r(ox-41, oy-11, 13, 7, C("#1c1c1c")); p.r(ox-41, oy-11, 13, 3, C("#454545"))
        p.r(ox-38, oy-19, 12, 7, C("#1c1c1c")); p.r(ox-38, oy-19, 12, 3, C("#454545"))
        p.poly([(ox-15,oy-19),(ox+13,oy-20),(ox+17,oy-7),(ox-11,oy-5)], suit)
        p.poly([(ox-15,oy-19),(ox+1,oy-19),(ox-1,oy-6),(ox-11,oy-5)], suit_d)
        p.r(ox-17, oy-28, 21, 11, C("#5a6e3a")); p.r(ox-17, oy-28, 21, 4, C("#74894c"))
        p.r(ox-12, oy-24, 11, 5, C("#43542c"))
        p.r(ox-4, oy-13, 13, 5, C("#5a3d22"))
        p.r(ox+11, oy-32, 16, 16, SKIN); p.r(ox+11, oy-32, 16, 6, SKIN_D)
        p.r(ox+21, oy-23, 4, 4, C("#161616")); p.r(ox+24, oy-17, 4, 3, SKIN_D)
        p.r(ox+10, oy-35, 18, 7, band); p.r(ox+10, oy-35, 18, 3, shade(band,1.45))
        p.poly([(ox+11,oy-33),(ox-1,oy-29),(ox,oy-25),(ox+11,oy-27)], band)
        p.limb(ox+9, oy-15, ox+21, oy-10, 8, SKIN)
        return
    hip_y = oy - 31
    for li in (1, 0):
        kx, ky, fx, fy = legs[li]; c = suit_d if li else suit
        p.limb(ox, hip_y, ox+kx, oy+ky, 11, c)
        p.limb(ox+kx, oy+ky, ox+fx, oy+fy, 9, suit_d if li else suit_l)
        p.r(ox+kx-5, oy+ky-3, 10, 7, shade(c, .75))          # đệm gối
        p.r(ox+fx-5, oy+fy-4, 15, 5, C("#1c1c1c"))            # giày
        p.r(ox+fx-5, oy+fy-4, 15, 2, C("#4a4a4a"))
    lx = lean
    p.r(ox-18+lx, hip_y-20, 12, 23, C("#5a6e3a"))              # ba lô
    p.r(ox-18+lx, hip_y-20, 12, 6, C("#74894c")); p.r(ox-16+lx, hip_y-12, 8, 10, C("#43542c"))
    p.r(ox-17+lx, hip_y-26, 10, 7, C("#8a9a5c"))
    p.poly([(ox-11+lx,hip_y+2),(ox-10+lx,hip_y-22),(ox+8+lx,hip_y-24),
            (ox+13+lx,hip_y-8),(ox+10+lx,hip_y+2)], suit)      # áo giáp
    p.poly([(ox-11+lx,hip_y+2),(ox-10+lx,hip_y-22),(ox-2+lx,hip_y-23),(ox-2+lx,hip_y+2)], suit_d)
    p.poly([(ox+2+lx,hip_y-23),(ox+8+lx,hip_y-24),(ox+13+lx,hip_y-8),(ox+7+lx,hip_y+1)], suit_l)
    p.r(ox-10+lx, hip_y-17, 21, 4, shade(suit, .55))           # dây đai
    p.r(ox-1+lx, hip_y-16, 6, 7, C("#c8a24a"))
    p.r(ox-11+lx, hip_y-3, 22, 6, C("#5a3d22")); p.r(ox-3+lx, hip_y-2, 8, 4, C("#c8a24a"))
    p.r(ox-14+lx, hip_y-2, 7, 10, C("#6e4f2e")); p.r(ox+9+lx, hip_y-2, 7, 10, C("#6e4f2e"))
    p.speckle(ox-9+lx, hip_y-21, 18, 17, [shade(suit,.8), shade(suit,1.18)], 26, 2)
    hy = hip_y - 24
    p.r(ox-3+lx, hy-4, 10, 6, SKIN_D)                          # cổ
    p.r(ox-9+lx, hy-20, 18, 18, SKIN); p.r(ox-9+lx, hy-20, 18, 5, SKIN_D)
    p.poly([(ox+6+lx,hy-9),(ox+12+lx,hy-6),(ox+6+lx,hy-3)], SKIN)
    p.r(ox+3+lx, hy-13, 5, 5, C("#161616")); p.r(ox+2+lx, hy-16, 8, 3, C("#3a2b1d"))
    p.r(ox-7+lx, hy-10, 4, 6, SKIN_D)
    if gear == "helmet":
        p.poly([(ox-12+lx,hy-15),(ox-10+lx,hy-25),(ox+4+lx,hy-28),(ox+13+lx,hy-20),
                (ox+13+lx,hy-15)], suit_d)
        p.r(ox-12+lx, hy-17, 26, 4, suit); p.r(ox-5+lx, hy-27, 11, 4, shade(suit,1.5))
    elif gear == "hood":
        p.poly([(ox-12+lx,hy-5),(ox-13+lx,hy-23),(ox+2+lx,hy-29),(ox+13+lx,hy-20),
                (ox+11+lx,hy-7),(ox+4+lx,hy-12),(ox-5+lx,hy-12)], suit_d)
        p.r(ox-13+lx, hy-23, 24, 5, suit)
    else:
        p.r(ox-9+lx, hy-28, 16, 7, C("#2b2118"))               # tóc
        p.r(ox-10+lx, hy-23, 20, 7, band); p.r(ox-10+lx, hy-23, 20, 3, shade(band,1.5))
        p.e(ox+9+lx, hy-19, 4, 4, band)
        wav = math.sin(phase)*4
        p.poly([(ox-9+lx,hy-21),(ox-26+lx,hy-17+wav),(ox-25+lx,hy-11+wav),(ox-9+lx,hy-15)], band)
        p.poly([(ox-9+lx,hy-16),(ox-22+lx,hy-9-wav),(ox-20+lx,hy-4-wav),(ox-9+lx,hy-11)], shade(band,.8))
    p.limb(ox+2+lx, hip_y-14, ox+13+lx, hip_y-7, 9, SKIN_D)    # tay sau
    p.r(ox+1+lx, hip_y-24, 13, 9, suit_l)                      # đệm vai
    p.r(ox+1+lx, hip_y-24, 13, 3, shade(suit_l,1.35))

RUN = [((13,-17,20,-1),(-9,-15,-19,-3)), ((11,-22,9,-10),(-13,-14,-20,-1)),
       ((4,-20,-3,-2),(-6,-19,-11,-11)), ((-9,-15,-19,-3),(13,-17,20,-1)),
       ((-13,-14,-20,-1),(11,-22,9,-10)), ((-6,-19,-11,-11),(4,-20,-3,-2))]
IDLE = ((7,-16,12,-1),(-6,-16,-12,-1)); JUMP = ((12,-21,18,-9),(-8,-19,-16,-14))

def soldier_sheet(name, suit, suit_d, suit_l, band, gear):
    frames = [("idle", IDLE, 0), ("aimup", IDLE, -2), ("aimdiag", IDLE, 2)]
    frames += [("run%d" % i, RUN[i], 1) for i in range(6)]
    frames += [("jump", JUMP, 2), ("dead", JUMP, 0)]
    p = P(64*len(frames), 72)
    for i, (nm, legs, lean) in enumerate(frames):
        ox, oy = i*64+32, 70
        if nm == "dead":  # ngã ngửa
            tmp = P(72, 72); draw_soldier(tmp, 36, 70, suit, suit_d, suit_l, band, JUMP, 0, gear)
            rot = tmp.img.rotate(72, resample=Image.BICUBIC, center=(36, 70))
            p.img.alpha_composite(rot, (i*64-4, 6)); continue
        bob = -2 if nm.startswith("run") and i % 2 else 0
        draw_soldier(p, ox, oy+bob, suit, suit_d, suit_l, band, legs, lean, gear, phase=i*1.1)
    save(p.img, name)
    p2 = P(80, 44); draw_soldier(p2, 40, 42, suit, suit_d, suit_l, band, IDLE, 0, gear, prone=True)
    save(p2.img, name.replace(".png", "_prone.png"))

soldier_sheet("player.png", C("#1f7a6d"), C("#14473f"), C("#2fa08c"), C("#d63031"), "band")
soldier_sheet("runner.png", C("#6d7a2b"), C("#4c571e"), C("#93a63e"), C("#c84a3a"), "band")
soldier_sheet("shooter.png", C("#8a4a2b"), C("#63331d"), C("#b06a3e"), C("#333333"), "helmet")
soldier_sheet("sniper.png", C("#5e4a8a"), C("#42336b"), C("#7d66b0"), C("#222222"), "hood")

# tay + súng (xoay theo hướng ngắm, gốc tại vai)
p = P(64, 28)
p.limb(4, 14, 26, 16, 10, SKIN); p.e(7, 14, 7, 7, SKIN); p.e(27, 16, 5, 5, SKIN)
p.r(16, 10, 30, 9, C("#26292e")); p.r(16, 10, 30, 3, C("#454b54"))       # thân súng
p.r(44, 11, 18, 5, C("#17191d")); p.r(44, 11, 18, 2, C("#33383f"))       # nòng
p.r(59, 9, 5, 9, C("#101216"))
for k in range(3): p.r(28+k*6, 14, 3, 4, C("#101216"))
p.poly([(24,19),(32,19),(30,28),(22,28)], C("#1c1f24"))                 # hộp đạn
p.r(19, 5, 10, 5, C("#33383f")); p.e(24, 7, 3, 3, C("#6ef3ff"))         # ống ngắm
p.r(8, 11, 10, 8, C("#3a2b1d")); p.r(8, 11, 10, 3, C("#543f2a"))         # báng
save(p.img, "arm.png")
p = P(36, 28)  # chớp đầu nòng
p.poly([(2,14),(24,4),(18,13),(34,16),(19,18),(26,26),(3,19)], C("#ffe27a"))
p.poly([(4,14),(18,9),(15,14),(24,16),(15,18),(19,22),(5,17)], C("#fff7d6"))
save(p.img, "muzzle.png")

# ---------------------------------------------------------------- địch máy/quái
def turret():
    p = P(72, 64)
    p.e(36, 60, 26, 5, C("#000000", 70))
    p.poly([(8,62),(16,36),(56,36),(64,62)], C("#4a5468"))
    p.poly([(8,62),(16,36),(30,36),(26,62)], C("#67758c"))
    p.r(6, 56, 60, 6, C("#2c3850"))
    for k in range(5): p.r(14+k*10, 46, 6, 6, C("#2c3850"))
    p.e(36, 32, 20, 16, C("#67758c")); p.e(29, 25, 11, 8, C("#8d99ae"))
    p.r(30, 28, 38, 11, C("#26292e")); p.r(30, 28, 38, 4, C("#454b54"))
    p.r(62, 26, 9, 15, C("#14161a"))
    for k in range(3): p.r(40+k*8, 32, 4, 4, C("#101216"))
    p.e(36, 32, 8, 8, C("#ff5a5a")); p.e(33, 29, 3, 3, C("#ffd9d9"))
    p.line([(14,40),(6,54),(16,62)], C("#c8a24a"), 4)
    p.e(36, 12, 4, 4, C("#ffb347")); p.r(34, 14, 4, 6, C("#2c3850"))
    save(p.img, "turret.png")

def drone():
    p = P(64, 48)
    p.line([(4,6),(60,6)], C("#e6f0fa", 200), 4)
    p.r(28, 5, 8, 8, C("#4a5468"))
    p.e(32, 24, 24, 14, C("#7d8aa5")); p.e(24, 17, 14, 8, C("#aab6c8"))
    p.r(6, 21, 52, 6, C("#4a5468")); p.r(6, 21, 52, 2, C("#8d99ae"))
    p.e(38, 24, 8, 8, C("#ff3b4e")); p.e(41, 21, 3, 3, C("#ffffff"))
    p.limb(18, 34, 13, 44, 5, C("#4a5468")); p.limb(46, 34, 51, 44, 5, C("#4a5468"))
    p.e(32, 37, 4, 4, C("#ffb347"))
    p.r(54, 10, 3, 11, C("#4a5468")); p.e(55, 9, 3, 3, C("#ff5a5a"))
    p.speckle(14, 14, 36, 16, [C("#67758c"), C("#aab6c8")], 22, 2)
    save(p.img, "drone.png")

def carrier():
    p = P(84, 48)
    p.poly([(16,24),(2,8),(24,15)], C("#aab6c8")); p.poly([(68,24),(82,8),(60,15)], C("#aab6c8"))
    p.e(42, 24, 30, 17, C("#e8edf2")); p.e(32, 17, 17, 9, C("#ffffff"))
    p.r(20, 17, 44, 13, C("#d63031")); p.r(20, 17, 44, 4, C("#ff7a7a"))
    p.e(42, 42, 5, 5, C("#ffd94d")); p.r(36, 36, 12, 5, C("#67758c"))
    save(p.img, "carrier.png")

def hopper():
    frames = P(112, 56)
    for f in range(2):
        p = P(56, 56); sq = 3 if f else 0
        p.e(28, 30+sq, 22, 20-sq, C("#59c46a")); p.e(20, 20+sq, 13, 10, C("#7ed492"))
        p.e(28, 40, 14, 10, C("#2e7d43"))
        for k in range(5): p.poly([(10+k*9,14+sq),(14+k*9,3+sq),(18+k*9,14+sq)], C("#2e7d43"))
        p.e(37, 22+sq, 9, 9, C("#ffffff")); p.e(40, 22+sq, 5, 5, C("#c2183f"))
        p.e(41, 20+sq, 2, 2, C("#ffffff"))
        p.d.arc([30,28+sq,48,42+sq], 20, 150, fill=C("#1e5c2e"), width=3)
        for k in range(3): p.poly([(34+k*5,36+sq),(37+k*5,42+sq),(40+k*5,36+sq)], C("#ffffff"))
        p.r(6, 49, 15, 6, C("#2e7d43")); p.r(35, 49, 15, 6, C("#2e7d43"))
        p.speckle(12, 16+sq, 32, 26, [C("#49a05e"), C("#7ed492")], 26, 2)
        frames.img.alpha_composite(p.img, (f*56, 0))
    save(frames.img, "hopper.png")

def spitter():
    frames = P(128, 76)
    for f in range(2):
        p = P(64, 76); pu = 2 if f else 0
        p.e(32, 44, 23+pu, 27, C("#8a4fd0")); p.e(23, 28, 14, 15, C("#a678e8"))
        p.e(32, 58, 15, 14, C("#5e2b96"))
        for k in range(6): p.e(14+(k%3)*17, 26+(k//3)*22, 4, 4, C("#7dff9a", 200))
        for k in range(4): p.poly([(12+k*13,20),(17+k*13,5),(22+k*13,20)], C("#5e2b96"))
        p.e(43, 30, 8, 8, C("#7dff9a")); p.e(46, 30, 4, 4, C("#1a2e1a"))
        p.e(51, 45, 9, 7, C("#c2183f")); p.e(53, 45, 5, 4, C("#7a1020"))
        p.limb(16, 64, 10, 74, 7, C("#5e2b96")); p.limb(48, 64, 54, 74, 7, C("#5e2b96"))
        p.speckle(14, 24, 36, 40, [C("#7d3fa0"), C("#a678e8")], 30, 2)
        frames.img.alpha_composite(p.img, (f*64, 0))
    save(frames.img, "spitter.png")

turret(); drone(); carrier(); hopper(); spitter()

# ---------------------------------------------------------------- boss (5)
def boss_base(w, h, pal):
    p = P(w, h); body, dark, lite, deep = [C(c) for c in pal]
    p.r(0, 0, w, h, body); p.r(0, 0, 18, h, lite); p.r(w-20, 0, 20, h, dark)
    p.r(0, 0, w, 22, dark); p.r(0, h-26, w, 26, deep)
    for i in range(6):
        py = 44 + i*((h-90)//5)
        p.r(12, py, w-24, 7, shade(body, .62)); p.r(12, py+7, w-24, 3, shade(body, 1.3))
    for px in range(14, w-8, 28):
        p.e(px, 11, 4, 4, deep); p.e(px, h-13, 4, 4, lite)
    p.speckle(10, 26, w-20, h-56, [shade(body,.82), shade(body,1.16)], 260, 3)
    return p

def leaf_cluster(p, cx, cy, r, tones, n=42):
    for _ in range(n):
        a, d = rng.random()*6.28, rng.random()*r*.85
        p.e(cx+math.cos(a)*d, cy+math.sin(a)*d*.62, r*(.24+rng.random()*.3),
            r*(.17+rng.random()*.2), C(rng.choice(tones)))
    for _ in range(18):
        a, d = rng.random()*6.28, rng.random()*r*.9
        p.r(cx+math.cos(a)*d, cy+math.sin(a)*d*.6-5, 5, 4, C(tones[-1]))

def bosses():
    # 1 pháo đài rừng 190x300 (vùng yếu quanh 95,215)
    p = boss_base(190, 300, ["#4a5d3a","#33402a","#68824f","#2c3a20"])
    for gx in (14, 142):
        p.r(gx, 118, 36, 66, C("#33402a")); p.r(gx, 118, 36, 10, C("#68824f"))
        p.e(gx+18, 146, 14, 14, C("#2c3a20"))
        p.r(gx-34, 140, 40, 12, C("#26292e")); p.r(gx-42, 138, 10, 16, C("#14161a"))
        for k in range(3): p.e(gx+9+k*10, 172, 6, 5, C("#8a7a52"))
    for k in range(7): p.e(20+k*25, 268, 16, 11, C("#7a6a48" if k%2 else "#8a7a52"))
    leaf_cluster(p, 30, 8, 52, ["#24513a","#2c5f43","#35734f","#49a05e","#7ed492"])
    leaf_cluster(p, 162, 10, 48, ["#24513a","#2c5f43","#35734f","#49a05e","#7ed492"])
    leaf_cluster(p, 96, -8, 56, ["#24513a","#2c5f43","#35734f","#49a05e","#7ed492"])
    p.r(93, -0, 5, 30, C("#4a3826"))
    p.poly([(98,2),(142,12),(98,24)], C("#c84a3a"))
    for k in range(3):
        p.line([(28+k*64,20),(18+k*64,110),(32+k*64,180)], C("#2c5f43"), 5)
    save(p.img, "boss0.png")
    # 2 lõi căn cứ 210x320
    p = boss_base(210, 320, ["#3c4a63","#28334a","#54687f","#1c2635"])
    for gx in (18, 158):
        p.r(gx, 176, 36, 96, C("#28334a")); p.r(gx, 176, 36, 11, C("#54687f"))
        for k in range(4): p.r(gx+6, 198+k*17, 24, 7, C("#141d2a"))
        p.e(gx+18, 164, 8, 8, C("#ffb347"))
    cx, cy = 105, 76
    for k in range(5):
        a = k*6.28/5
        p.poly([(cx,cy),(cx+math.cos(a)*42,cy+math.sin(a)*42),
                (cx+math.cos(a+.7)*36,cy+math.sin(a+.7)*36)], C("#67758c"))
    p.e(cx, cy, 14, 14, C("#1c2635")); p.e(cx, cy, 7, 7, C("#aab6c8"))
    p.d.ellipse([cx-48,cy-48,cx+48,cy+48], outline=C("#28334a"), width=7)
    for gx in (30, 180):
        p.r(gx-7, 30, 14, 130, C("#46536b")); p.r(gx-7, 30, 5, 130, C("#7d8fa8"))
        p.e(gx, 90, 6, 10, C("#6ef3ff"))
    for px in range(0, 210, 26):
        p.poly([(px,294),(px+13,294),(px+6,320),(px-7,320)],
               C("#e8b93a" if (px//26)%2 else "#22262e"))
    save(p.img, "boss1.png")
    # 3 tượng đá cổ 200x340
    p = boss_base(200, 340, ["#6e6257","#4e463e","#8a7d6e","#38312a"])
    p.poly([(10,10),(100,-0),(190,10),(170,44),(30,44)], C("#4e463e"))
    p.e(100, 84, 52, 44, C("#7a6e60")); p.e(84, 68, 30, 25, C("#8a7d6e"))
    p.e(80, 80, 9, 11, C("#7fe3ff")); p.e(120, 80, 9, 11, C("#7fe3ff"))
    p.r(66, 62, 24, 8, C("#38312a")); p.r(110, 62, 24, 8, C("#38312a"))
    p.poly([(94,84),(106,84),(100,102)], C("#4e463e"))
    p.r(74, 112, 52, 9, C("#38312a"))
    for k in range(5): p.poly([(78+k*11,121),(84+k*11,134),(90+k*11,121)], C("#e8e0cc"))
    for gx in (2, 168):
        p.limb(gx+16, 150, gx+2, 238, 30, C("#6e6257"))
        p.limb(gx+2, 238, gx+13, 306, 24, C("#4e463e"))
        for k in range(3): p.r(gx+3+k*10, 304, 9, 20, C("#6e6257"))
    leaf_cluster(p, 32, 26, 40, ["#37573f","#42684b","#5d8a5f","#93c48a"])
    leaf_cluster(p, 172, 140, 36, ["#37573f","#42684b","#5d8a5f","#93c48a"])
    for k in range(10): p.r(14+(k*61)%172, (k*83)%320, 4, 26, C("#bee bff".replace(" ",""), 130))
    save(p.img, "boss2.png")
    # 4 lò năng lượng 220x310
    p = boss_base(220, 310, ["#54687f","#3d4f63","#7d9cc0","#2a3a4c"])
    for k in range(4):
        px, ph = 8+k*54, 52+(k*37)%36
        p.poly([(px,8),(px+22,8-ph),(px+46,8)], C("#aae1ff", 235))
        p.poly([(px+22,8-ph),(px+46,8),(px+26,8)], C("#e6f8ff", 245))
    for gx in (24, 196):
        p.r(gx-8, 36, 16, 176, C("#2a3a4c")); p.e(gx, 120, 7, 11, C("#6ef3ff"))
        p.r(gx-12, 28, 24, 12, C("#3d4f63")); p.r(gx-12, 206, 24, 12, C("#3d4f63"))
    p.e(110, 84, 54, 42, C("#3d4f63")); p.e(110, 84, 42, 31, C("#54687f"))
    for k in range(6):
        a = k*6.28/6; p.e(110+math.cos(a)*33, 84+math.sin(a)*23, 6, 6, C("#6ef3ff"))
    for k in range(8): p.e(18+k*27, 282, 18, 12, C("#ffffff", 235))
    p.line([(20,248),(64,282),(42,298)], C("#6ef3ff", 190), 4)
    save(p.img, "boss3.png")
    # 5 mẹ ngoài hành tinh 230x350
    p = boss_base(230, 350, ["#52236e","#3a1450","#7d3fa0","#2c0f42"])
    for i in range(3):
        p.line([(24,100+i*84),(-30,120+i*84),(-52,176+i*80)], C("#3a1450"), 18-i*3)
        for k in range(4): p.e(2-k*14, 112+i*84+k*8, 4, 4, C("#7dff9a", 210))
    p.e(115, 76, 64, 54, C("#5e2b7d")); p.e(96, 54, 37, 29, C("#7d3fa0"))
    p.e(115, 72, 21, 16, C("#7dff9a")); p.e(115, 72, 10, 12, C("#12351e"))
    p.e(68, 94, 10, 10, C("#c9ffd9")); p.e(68, 94, 5, 5, C("#12351e"))
    p.e(162, 94, 10, 10, C("#c9ffd9")); p.e(162, 94, 5, 5, C("#12351e"))
    for k in range(7): p.poly([(78+k*12,116),(85+k*12,136),(92+k*12,116)], C("#eaffea"))
    for i in range(6):
        px, py = 40+(i%3)*74, 186+(i//3)*64
        p.e(px, py, 21, 26, C("#7dff9a", 80)); p.e(px, py, 13, 17, C("#59d98a"))
        p.e(px-4, py-6, 5, 6, C("#c9ffd9"))
    for k in range(3):
        p.line([(26+k*78,342),(56+k*78,238),(88+k*62,176)], C("#be5ae6", 150), 4)
    save(p.img, "boss4.png")
    # lõi yếu phát sáng (đặt chồng lên boss, nhấp nháy bằng tween)
    p = P(96, 96)
    p.e(48, 48, 46, 46, C("#ff3c46", 70)); p.e(48, 48, 36, 36, C("#e83a4a"))
    p.e(48, 48, 26, 26, C("#ff7a4a")); p.e(48, 48, 16, 16, C("#ffe27a"))
    p.e(40, 38, 8, 10, C("#ffffff", 235))
    p.d.ellipse([10,10,86,86], outline=C("#7a1020"), width=5)
    save(p.img, "core.png")

bosses()

# ---------------------------------------------------------------- tileset nền/bục
STAGE_PAL = [
 dict(ground="#5a4632", top="#3f9e4d", plat="#7a5638", platTop="#49b85c"),
 dict(ground="#3a4152", top="#8d99ae", plat="#4a5468", platTop="#aab6c8"),
 dict(ground="#5d5348", top="#7a9e5f", plat="#6e6257", platTop="#8fb573"),
 dict(ground="#8aa5bd", top="#ffffff", plat="#6d87a3", platTop="#eaf4ff"),
 dict(ground="#33204a", top="#7d3fa0", plat="#472a63", platTop="#9b59c4"),
]
def tiles():
    for sg, pal in enumerate(STAGE_PAL):
        g, top = C(pal["ground"]), C(pal["top"])
        p = P(160, 72)
        p.r(0, 0, 160, 72, g); p.r(0, 16, 160, 7, shade(g, .62)); p.r(0, 40, 160, 9, shade(g, .78))
        p.r(0, 60, 160, 6, shade(g, 1.14))
        for _ in range(46):
            x, y = rng.random()*152, 24+rng.random()*42
            if sg == 1: p.r(x, y, 18, 4, C("#a0afc8", 110)); p.e(x+3, y+2, 2, 2, C("#aab6c8"))
            elif sg == 4:
                p.line([(x,y),(x+14,y-6),(x+28,y+1)], C("#be5ae6", 160), 3)
                p.e(x+14, y-4, 3, 3, C("#7dff9a", 210))
            else:
                p.e(x, y, 6+rng.random()*8, 4+rng.random()*4, shade(g, .7))
                p.e(x-2, y-2, 4+rng.random()*5, 3, shade(g, 1.3))
        p.r(0, 0, 160, 14, top); p.r(0, 0, 160, 4, shade(top, 1.35))
        for x in range(2, 156, 13):
            if sg in (0, 2):
                for k in range(4):
                    p.poly([(x+k*3,2),(x+k*3+2,-6-rng.random()*6),(x+k*3+5,2)],
                           C("#2e8a44" if k % 2 else "#49b85c"))
                if rng.random() < .25: p.e(x+6, 0, 3, 3, C(rng.choice(["#ffd94d","#ff9ecb"])))
            elif sg == 1:
                p.r(x, 3, 10, 3, C("#1e2838", 150)); p.e(x+2, 9, 2, 2, C("#5d6b82"))
            elif sg == 3:
                p.e(x+7, 2, 11, 5, C("#ffffff"))
                if rng.random() < .5: p.r(x+3+rng.random()*8, 0, 3, 3, C("#bfe8ff"))
            else:
                p.e(x+6, 3, 8, 5, C("#9b59c4"))
                if rng.random() < .4: p.e(x+6, 0, 3, 3, C("#7dff9a", 230))
        save(p.img, "ground%d.png" % sg)
        # bục one-way
        p = P(128, 24); pl, pt = C(pal["plat"]), C(pal["platTop"])
        if sg == 1:
            p.r(0, 0, 128, 11, C("#67758c")); p.r(0, 0, 128, 4, C("#aab6c8"))
            for x in range(5, 124, 16): p.r(x, 5, 8, 4, C("#2c3850"))
            for x in range(0, 128, 22):
                p.poly([(x,11),(x+11,11),(x+5,19),(x-6,19)],
                       C("#e8b93a" if (x//22) % 2 else "#22262e"))
        elif sg == 3:
            p.poly([(0,4),(10,0),(118,0),(128,6),(112,17),(16,17)], C("#bfe0f7"))
            p.poly([(10,0),(118,0),(104,9),(26,9)], C("#eaf6ff"))
            p.line([(38,3),(54,12)], C("#5a96c8", 200), 2); p.line([(88,2),(78,11)], C("#5a96c8", 200), 2)
            for k in range(3):
                p.poly([(20+k*42,16),(27+k*42,24),(34+k*42,16)], C("#bee6ff", 220))
        elif sg == 4:
            p.e(64, 9, 64, 10, C("#6d3496")); p.e(64, 5, 64, 7, C("#9b59c4"))
            for x in range(12, 122, 26):
                p.e(x, 6, 5, 4, C("#7dff9a", 200))
                p.line([(x,13),(x+4,22),(x,24)], C("#472a63"), 4)
        else:
            p.r(0, 9, 128, 8, C("#5a4030"))
            for x in range(1, 112, 21):
                p.r(x, 0, 19, 11, C("#8a6544" if (x//21) % 2 else "#7a5638"))
                p.r(x, 0, 19, 3, C("#a67c52"))
                p.line([(x+3,7),(x+10,5),(x+16,8)], C("#322212", 140), 2)
                p.e(x+4, 6, 2, 2, C("#3a2b1d")); p.e(x+15, 6, 2, 2, C("#3a2b1d"))
            p.r(0, 15, 128, 3, C("#4a3826"))
        save(p.img, "plat%d.png" % sg)
        # khối chắn
        p = P(64, 56)
        if sg in (1, 3):
            base = C("#7d9cc0") if sg == 3 else C("#4a5468")
            p.r(0, 0, 64, 56, base); p.r(0, 0, 64, 10, pt); p.r(6, 17, 52, 33, shade(base, .72))
            for k in range(3): p.r(11, 22+k*11, 42, 4, shade(base, 1.35))
            p.e(9, 7, 3, 3, C("#d7e2f0")); p.e(55, 7, 3, 3, C("#d7e2f0"))
        elif sg == 4:
            p.e(32, 28, 31, 27, C("#52236e")); p.e(24, 20, 15, 19, C("#7dff9a", 90))
            p.e(24, 20, 8, 11, C("#59d98a")); p.e(21, 15, 3, 4, C("#c9ffd9"))
        else:
            p.r(0, 0, 64, 56, C("#7a5a38")); p.r(0, 0, 64, 10, C("#966f45"))
            for k in range(1, 4): p.r(0, k*14, 64, 3, C("#281a0c", 150))
            p.line([(4,4),(60,52)], C("#281a0c", 160), 6); p.line([(60,4),(4,52)], C("#281a0c", 160), 6)
            p.r(0, 0, 7, 56, C("#000000", 70)); p.r(57, 0, 7, 56, C("#000000", 70))
        save(p.img, "block%d.png" % sg)
tiles()


# ---------------------------------------------------------------- cầu + nước (v2.1)
def bridge_water():
    # mặt cầu ván gỗ 128x24: ván ngang, dầm dọc, đinh
    p = P(128, 24)
    p.r(0, 12, 128, 7, C("#4a3826")); p.r(0, 19, 128, 5, C("#33261a"))
    for x in range(1, 112, 21):
        p.r(x, 0, 19, 13, C("#966f45" if (x//21) % 2 else "#845c36"))
        p.r(x, 0, 19, 4, C("#b98a58"))
        p.line([(x+3, 9), (x+10, 7), (x+16, 10)], C("#322212", 150), 2)
        p.e(x+4, 6, 2, 2, C("#2c1e10")); p.e(x+15, 6, 2, 2, C("#2c1e10"))
    for x in range(6, 128, 42):  # cọc cầu thò xuống nước
        p.r(x, 18, 8, 6, C("#3a2b1d"))
    save(p.img, "bridge.png")
    # nước 128x36: sóng sáng lặp ngang, cuộn bằng tilePositionX
    p = P(128, 36)
    p.r(0, 0, 128, 36, C("#1d6f9e")); p.r(0, 0, 128, 5, C("#57b6dd"))
    p.r(0, 26, 128, 10, C("#14506f"))
    for row, yy in enumerate((4, 13, 22, 30)):
        for k in range(4):
            x = (k * 32 + row * 13) % 128
            p.line([(x, yy), (x+9, yy-3), (x+18, yy)], C("#bfeaff", 220), 3)
            p.line([(x+4, yy+4), (x+13, yy+2)], C("#7fd0f2", 160), 2)
    for _ in range(26):
        p.e(rng.random()*128, 6+rng.random()*26, 2, 1, C("#dff6ff", 200))
    save(p.img, "water.png")
bridge_water()

# ---------------------------------------------------------------- background parallax (960x540, lặp ngang)
def wrapped(draw_fn, w=960):
    for off in (-w, 0, w): draw_fn(off)

def backgrounds():
    skies = [("#7ec8e8","#c9efd2"), ("#2b3a55","#7d8aa5"), ("#8fd0f0","#e3f6ff"),
             ("#a8c8e8","#eef6ff"), ("#160a2e","#3d1454")]
    for sg in range(5):
        # --- lớp xa (đặc, jpeg) ---
        p = P(960, 540)
        top, bot = C(skies[sg][0]), C(skies[sg][1])
        for y in range(540):
            f = y/540
            p.r(0, y, 960, 1, tuple(int(top[i]+(bot[i]-top[i])*f) for i in range(3)) + (255,))
        if sg in (0, 2):
            p.e(806, 86, 60, 60, C("#ffecA0".lower(), 90)); p.e(806, 86, 37, 37, C("#fff3b0"))
            p.e(806, 86, 30, 30, C("#ffe98a"))
        if sg == 3: p.e(824, 78, 31, 31, C("#f4faff")); p.e(811, 69, 26, 26, C("#a8c8e8", 150))
        if sg == 1: p.e(830, 72, 27, 27, C("#e8eef7")); p.e(819, 63, 23, 23, C("#2b3a55", 140))
        if sg in (0, 2, 3):
            def clouds(off):
                for cx, cy, s in [(140,80,1),(430,52,.8),(700,110,1.15),(60,150,.7),(880,160,.9)]:
                    for dx, dy, rx, ry in [(0,0,48,16),(32,-10,34,14),(-36,-6,30,12),(6,7,40,12)]:
                        p.e(off+cx+dx*s, cy+dy*s, rx*s, ry*s, C("#ffffff", 205))
            wrapped(clouds)
        if sg == 4:
            for i in range(130): p.r((i*167) % 960, (i*71) % 340, 2, 2, C("#ffffff", 200))
            p.e(788, 104, 55, 55, C("#7a3fc0")); p.e(771, 87, 41, 41, C("#8a4fd0"))
            p.e(759, 121, 17, 11, C("#5e2b96")); p.e(807, 77, 13, 9, C("#a678e8"))
            p.d.ellipse([788-98,114-22,788+98,114+22], outline=C("#be8cff", 190), width=9)
        def far(off):
            r = random.Random(1000+sg)
            if sg == 0:
                p.poly([(off-40,470),(off+150,215),(off+340,470)], C("#5d9e78"))
                p.poly([(off+150,215),(off+340,470),(off+220,470)], C("#4c8a66"))
                p.poly([(off+430,470),(off+590,255),(off+770,470)], C("#4c8a66"))
                p.poly([(off+760,470),(off+900,300),(off+1020,470)], C("#5d9e78"))
                for k in range(17):
                    leaf_cluster(p, off+10+k*58+r.random()*22, 398+r.random()*34, 54+r.random()*26,
                                 ["#3e7d5a","#356e4e","#478a63","#5da878"], 30)
            elif sg == 1:
                for bx, bw, bh in [(30,200,245),(268,54,320),(356,104,212),(520,180,265),
                                   (736,60,330),(830,110,225)]:
                    p.r(off+bx, 470-bh, bw, bh, C("#3c4a63")); p.r(off+bx, 470-bh, bw, 14, C("#2c3850"))
                    for wy in range(470-bh+30, 446, 34):
                        for wx in range(off+bx+16, off+bx+bw-22, 32):
                            p.r(wx, wy, 15, 19, C("#ffd66e", 235) if r.random() < .7 else C("#7896be", 140))
                p.r(off+262, 140, 66, 16, C("#2c3850")); p.r(off+730, 130, 72, 16, C("#2c3850"))
                for k in range(6):
                    p.e(off+295+k*16, 118-k*17, 17+k*6, 12+k*4, C("#c8d4e4", 70))
                    p.e(off+766+k*15, 108-k*16, 16+k*6, 11+k*4, C("#c8d4e4", 65))
                p.e(off+295, 134, 5, 5, C("#ff5a5a")); p.e(off+766, 124, 5, 5, C("#ff5a5a"))
            elif sg == 2:
                p.poly([(off-30,470),(off+110,150),(off+300,125),(off+470,470)], C("#5d84a6"))
                p.poly([(off+300,125),(off+470,470),(off+370,470)], C("#4c7194"))
                p.poly([(off+560,470),(off+720,170),(off+900,470)], C("#5d84a6"))
                for k in range(9):
                    p.line([(off+40+k*52,215+k*20),(off+130+k*44,255+k*20)], C("#1e3750", 95), 4)
                for fx in (off+350, off+812):
                    for x in range(58):
                        f = 1-abs(x-29)/29
                        p.r(fx+x, 140, 1, 330, C("#dff4ff", int(150+100*f)))
                    for k in range(26):
                        p.r(fx+4+r.random()*50, 150+r.random()*300, 3, 30+r.random()*40, C("#ffffff", 200))
                    p.e(fx+29, 464, 62, 18, C("#ffffff", 175)); p.e(fx, 454, 36, 14, C("#ffffff", 140))
                leaf_cluster(p, off+110, 400, 60, ["#466b52","#3a5c45","#527a5e","#6d9e7a"], 32)
                leaf_cluster(p, off+610, 410, 54, ["#466b52","#3a5c45","#527a5e","#6d9e7a"], 32)
            elif sg == 3:
                p.poly([(off-40,470),(off+200,145),(off+450,470)], C("#7d9cc0"))
                p.poly([(off+200,145),(off+450,470),(off+290,470)], C("#6889ad"))
                p.poly([(off+148,208),(off+200,145),(off+256,210),(off+222,193),(off+200,217),
                        (off+176,195)], C("#ffffff"))
                p.poly([(off+520,470),(off+700,215),(off+900,470)], C("#6889ad"))
                p.poly([(off+662,258),(off+700,215),(off+740,260),(off+716,247),(off+698,266)],
                       C("#eef6ff"))
                for k in range(21):
                    px, ph = off+6+k*47+r.random()*16, 62+r.random()*46
                    p.poly([(px,470),(px+16,470-ph),(px+32,470)], C("#3d5c74"))
                    p.poly([(px+6,470-ph*.45),(px+16,470-ph),(px+26,470-ph*.45)], C("#dff2ff"))
            else:
                for k in range(8):
                    px, ph = off+30+k*122+r.random()*30, 175+r.random()*135
                    p.poly([(px,470),(px+24,470-ph),(px+56,470-ph*.82),(px+70,470)], C("#2c1145"))
                    p.poly([(px+24,470-ph),(px+56,470-ph*.82),(px+43,470)], C("#3a1a5c"))
                    p.line([(px+32,456),(px+20,470-ph*.5),(px+32,470-ph*.86)], C("#7dff9a", 150), 3)
                    p.e(px+32, 470-ph*.6, 4, 4, C("#7dff9a", 235))
                p.e(off+470, 430, 130, 62, C("#33184f")); p.e(off+440, 402, 60, 42, C("#3f2060"))
        wrapped(far)
        p.img.convert("RGB").save(os.path.join(OUT, "bg%d_far.jpg" % sg), quality=84)
        print("bg%d_far.jpg" % sg, os.path.getsize(os.path.join(OUT, "bg%d_far.jpg" % sg))//1024, "KB")
        # --- lớp giữa (trong suốt) ---
        p = P(960, 540)
        def mid(off):
            r = random.Random(2000+sg)
            if sg in (0, 2):
                tones = (["#24513a","#2c5f43","#35734f","#49a05e","#7ed492"] if sg == 0
                         else ["#2e4a38","#37573f","#42684b","#5d8a5f","#93c48a"])
                for tx in (off+190, off+560, off+880):
                    p.poly([(tx-15,470),(tx-8,318),(tx+8,318),(tx+17,470)], C("#4a3826"))
                    p.poly([(tx+2,470),(tx+6,318),(tx+17,470)], C("#3a2b1d"))
                    for k in range(7):
                        p.line([(tx-9+r.random()*18,462),(tx-5+r.random()*11,400),
                                (tx-7+r.random()*13,328)], C("#140e08", 140), 2)
                    p.limb(tx, 342, tx-82, 282, 11, C("#4a3826"))
                    p.limb(tx, 334, tx+88, 272, 11, C("#4a3826"))
                    p.limb(tx, 324, tx+7, 250, 10, C("#4a3826"))
                    leaf_cluster(p, tx-88, 266, 70, tones, 46)
                    leaf_cluster(p, tx+94, 256, 74, tones, 46)
                    leaf_cluster(p, tx+5, 228, 84, tones, 52)
                    leaf_cluster(p, tx-28, 296, 58, tones, 38)
                    for k in range(4):
                        vx, vl = tx-78+k*52+r.random()*18, 66+r.random()*86
                        p.line([(vx,290),(vx+8,290+vl*.6),(vx-4,290+vl)], C(tones[1]), 4)
                        for j in range(5): p.e(vx+((j % 2)*10-5), 304+j*vl/5, 8, 5, C(tones[3]))
                for bx in (off+30, off+380, off+730):
                    leaf_cluster(p, bx, 450, 48, tones, 34)
            elif sg == 1:
                p.r(off, 300, 960, 170, C("#2a3549")); p.r(off, 300, 960, 13, C("#3c4a63"))
                for px in range(off, off+960, 96):
                    p.r(px, 300, 4, 170, C("#000000", 120))
                    for py in range(320, 462, 34):
                        p.e(px+11, py, 3, 3, C("#8d99ae")); p.e(px+85, py, 3, 3, C("#8d99ae"))
                p.r(off, 384, 960, 5, C("#000000", 110))
                p.r(off, 342, 960, 19, C("#54687f")); p.r(off, 342, 960, 6, C("#7d8fa8"))
                p.r(off, 356, 960, 5, C("#37455e"))
                for px in range(off+58, off+960, 118):
                    p.r(px, 338, 15, 27, C("#46536b")); p.r(px+3, 338, 4, 27, C("#8d99ae"))
                for vx in (off+210, off+640):
                    p.d.ellipse([vx-13,315,vx+13,341], outline=C("#c84a3a"), width=5)
                    p.line([(vx-13,328),(vx+13,328)], C("#c84a3a"), 4)
                    p.line([(vx,315),(vx,341)], C("#c84a3a"), 4)
                for px in range(off, off+960, 28):
                    p.poly([(px,444),(px+14,444),(px+4,470),(px-10,470)],
                           C("#e8b93a" if (px//28) % 2 else "#22262e"))
                for lx in (off+150, off+520, off+850):
                    p.r(lx-2, 300, 5, 28, C("#22262e"))
                    p.e(lx, 338, 30, 30, C("#ffcd6e", 60)); p.e(lx, 336, 9, 9, C("#ffd97a"))
                for bx in (off+70, off+430, off+790):
                    p.r(bx, 402, 70, 44, C("#222e42"))
                    for k in range(4): p.r(bx+6, 409+k*10, 58, 4, C("#46536b"))
            elif sg == 3:
                for px, ph in [(110,205),(330,160),(540,225),(760,170),(915,195)]:
                    px += off
                    p.r(px-6, 442, 12, 28, C("#4a3826"))
                    for j in range(6):
                        w, y = 86-j*13, 452-j*(ph/6)
                        p.poly([(px-w/2,y),(px,y-ph/4.2),(px+w/2,y)],
                               C("#2e5c4a" if j % 2 else "#356854"))
                        p.poly([(px-w/2+7,y-4),(px,y-ph/4.2+9),(px+w/2-7,y-4)],
                               C("#ffffff", 205))
                for px, ph in [(40,52),(250,76),(660,60),(860,84)]:
                    px += off
                    p.poly([(px,470),(px+12,470-ph),(px+26,470)], C("#96dcff", 215))
                    p.poly([(px+12,470-ph),(px+26,470),(px+15,470)], C("#dcf5ff", 240))
                p.e(off+480, 466, 480, 22, C("#ffffff", 215))
            else:
                for bx in (off+180, off+560, off+900):
                    p.e(bx, 444, 132, 76, C("#451a5e")); p.e(bx-32, 412, 82, 54, C("#52236e"))
                    p.e(bx+30, 428, 58, 42, C("#3a1450"))
                    for k in range(4):
                        p.line([(bx-92+k*58,462),(bx-74+k*58,408),(bx-40+k*46,384)],
                               C("#be5ae6", 140), 4)
                    for k in range(5):
                        px, py = bx-86+k*46+r.random()*14, 420-r.random()*38
                        p.e(px, py, 17, 22, C("#7dff9a", 75)); p.e(px, py, 10, 14, C("#59d98a"))
                        p.e(px-3, py-5, 4, 5, C("#c9ffd9"))
                for bx in (off+390, off+770):
                    p.line([(bx,464),(bx+38,372),(bx+14,292)], C("#3a1450"), 16)
                    p.e(bx+14, 292, 11, 11, C("#52236e"))
        wrapped(mid)
        save(p.img, "bg%d_mid.png" % sg, quantize=192)
backgrounds()

# ---------------------------------------------------------------- hiệu ứng/đạn/vật phẩm
def fx():
    p = P(20, 8); p.r(2, 2, 15, 4, C("#fff2cc")); p.r(12, 1, 7, 6, C("#ffffff"))
    p.r(0, 3, 4, 2, C("#ffbe50", 200)); save(p.img, "bullet.png")
    p = P(20, 8); p.r(2, 2, 15, 4, C("#ffd94d")); p.r(12, 1, 7, 6, C("#fff7d6")); save(p.img, "bullet_s.png")
    p = P(44, 12); p.r(2, 3, 40, 6, C("#6ef3ff", 130)); p.r(2, 4, 40, 4, C("#6ef3ff"))
    p.r(2, 5, 40, 2, C("#ffffff")); save(p.img, "laser.png")
    p = P(30, 30); p.e(15, 15, 14, 14, C("#ff6e28", 140)); p.e(15, 15, 11, 11, C("#ff8a3d"))
    p.e(12, 12, 7, 7, C("#ffe27a")); p.e(10, 10, 3, 3, C("#fff7d6")); save(p.img, "fireball.png")
    p = P(22, 22); p.e(11, 11, 10, 10, C("#ff468c", 95)); p.e(11, 11, 6, 6, C("#ff468c"))
    p.e(11, 11, 3, 3, C("#ffffff")); save(p.img, "ebullet.png")
    p = P(28, 28); p.e(14, 14, 13, 13, C("#6e6257")); p.e(10, 10, 7, 7, C("#8a7d6e"))
    p.line([(6,8),(15,17),(22,10)], C("#282018", 190), 3); save(p.img, "rock.png")
    p = P(12, 12); p.e(6, 6, 5, 5, C("#ffffff")); save(p.img, "dot.png")
    # nổ 6 khung
    sheet = P(64*6, 64)
    for f in range(6):
        p = P(64, 64); r = 8+f*5.2; a = 255-f*34
        p.e(32, 32, r, r, C("#ff5a3c", a)); p.e(32, 32, r*.72, r*.72, C("#ff9a3d", a))
        p.e(32, 32, r*.45, r*.45, C("#ffe27a", a)); p.e(32, 32, r*.22, r*.22, C("#fff7d6", a))
        for k in range(10):
            ang = k*6.28/10+f*.5
            p.e(32+math.cos(ang)*r*1.12, 32+math.sin(ang)*r*1.12, 3.4, 3.4, C("#ffb347", a))
        sheet.img.alpha_composite(p.img, (f*64, 0))
    save(sheet.img, "explosion.png")
    # cảm biến vũ khí
    p = P(48, 64); p.r(20, 0, 8, 26, C("#39424f")); p.r(20, 0, 3, 26, C("#67758c"))
    p.r(4, 24, 40, 40, C("#2c333e")); p.r(4, 24, 40, 8, C("#4a5468"))
    p.r(10, 31, 28, 27, C("#d63031")); p.r(10, 31, 28, 8, C("#ff7a7a"))
    p.e(24, 45, 9, 9, C("#ffd94d")); p.e(21, 42, 3, 3, C("#fff7d6"))
    save(p.img, "sensor.png")
    # viên nang vật phẩm
    p = P(40, 36); p.e(20, 17, 18, 15, C("#e8edf2")); p.e(14, 11, 10, 7, C("#ffffff"))
    p.r(5, 12, 30, 11, C("#d63031")); p.r(5, 12, 30, 4, C("#ff7a7a"))
    save(p.img, "pickup.png")
    # icon PWA: lính + súng trên nền rừng
    for size, nm in [(192, "icon-192.png"), (512, "icon-512.png"), (512, "icon-maskable-512.png")]:
        p = P(size, size)
        for y in range(size):
            f = y/size
            p.r(0, y, size, 1, tuple(int(a+(b-a)*f) for a, b in
                zip((18,60,44), (8,26,34))) + (255,))
        leaf_cluster(p, size*.16, size*.9, size*.3, ["#24513a","#2c5f43","#35734f","#49a05e"], 40)
        leaf_cluster(p, size*.88, size*.92, size*.28, ["#24513a","#2c5f43","#35734f","#49a05e"], 40)
        s = P(64, 72)
        draw_soldier(s, 32, 70, C("#1f7a6d"), C("#14473f"), C("#2fa08c"), C("#d63031"), RUN[0], 1)
        sc = size/86
        big = s.img.resize((int(64*sc), int(72*sc)), Image.NEAREST)
        p.img.alpha_composite(big, (int(size*.5-32*sc), int(size*.94-72*sc)))
        save(p.img, nm)
fx()

# ---------------------------------------------------------------- âm thanh tổng hợp
SR = 22050
def wav(name, samples):
    path = os.path.join(OUT, name)
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", max(-32767, min(32767, int(s*32767))))
                                for s in samples))
    print(name, os.path.getsize(path)//1024, "KB")

def tone(f0, f1, dur, vol=.3, kind="square"):
    n = int(SR*dur); out = []
    for i in range(n):
        f = f0+(f1-f0)*i/n; ph = (i*f/SR) % 1
        v = (1 if ph < .5 else -1) if kind == "square" else math.sin(2*math.pi*i*f/SR)
        out.append(v*vol*(1-i/n)**1.4)
    return out

def noise(dur, vol=.4, lp=.25):
    n = int(SR*dur); out = []; last = 0
    for i in range(n):
        last += lp*((rng.random()*2-1)-last)
        out.append(last*vol*2.2*(1-i/n)**1.2)
    return out

def mix(*tracks):
    n = max(len(t) for t in tracks); out = [0.0]*n
    for t in tracks:
        for i, v in enumerate(t): out[i] += v
    return out

def seq(notes, step, vol=.22, kind="square"):
    out = []
    for f in notes:
        out += tone(f, f, step, vol, kind) if f else [0.0]*int(SR*step)
    return out

wav("shoot.wav", tone(880, 220, .07, .16))
wav("shoot_m.wav", tone(990, 260, .06, .15))
wav("shoot_s.wav", noise(.1, .22, .6))
wav("shoot_l.wav", tone(1500, 300, .18, .16, "sine"))
wav("shoot_f.wav", tone(520, 130, .2, .24, "sine"))
wav("eshoot.wav", tone(330, 150, .09, .08))
wav("hit.wav", tone(210, 95, .06, .14))
wav("boom.wav", mix(noise(.34, .5, .18), tone(150, 42, .32, .4, "sine")))
wav("boom_big.wav", mix(noise(.8, .62, .1), tone(95, 34, .75, .5, "sine")))
wav("jump.wav", tone(300, 660, .15, .12))
wav("pickup.wav", seq([660, 880, 1320], .075, .2))
wav("extra.wav", seq([523, 659, 784, 1046], .11, .2))
wav("death.wav", seq([520, 420, 320, 180], .14, .24, "sine"))
wav("alarm.wav", seq([740, 520, 740, 520, 740, 520], .21, .2))
wav("hurt.wav", tone(420, 140, .16, .26, "sine"))

def music(name, root, bpm=152):
    scale = [1, 1.189, 1.335, 1.498, 1.782, 2, 2.378, 2.67]
    lead = [0,-1,2,-1,4,-1,2,3,0,-1,2,-1,5,4,2,-1,0,-1,2,-1,4,-1,6,5,4,3,2,1,2,-1,-1,-1]
    bass = [0,0,7,0,0,0,5,7,0,0,7,0,3,3,5,5]
    step = 60/bpm/2; out = [0.0]*int(SR*step*64)
    for rep in range(2):
        for s in range(32):
            t0 = int(SR*step*(rep*32+s))
            if lead[s] >= 0:
                tr = tone(root*4*scale[lead[s]], root*4*scale[lead[s]], step*.92, .11)
                for i, v in enumerate(tr): out[t0+i] += v
            if s % 2 == 0:
                f = root*2**(bass[(s//2) % 16]/12)
                tr = tone(f, f, step*1.8, .2, "sine")
                for i, v in enumerate(tr):
                    if t0+i < len(out): out[t0+i] += v
            if s % 4 == 2:
                tr = noise(.035, .07, .85)
                for i, v in enumerate(tr): out[t0+i] += v
    wav(name, out)

music("music.wav", 110)
music("music2.wav", 87.3, 164)

# ---------------------------------------------------------------- v3: top-down + boss mới + bẫy
# Gốc toạ độ xoay: trục x = hướng tiến (forward), trục y = sang bên (side).
def _rot(cx, cy, x, y, ang):
    ca, sa = math.cos(ang), math.sin(ang)
    return (cx + x*ca - y*sa, cy + x*sa + y*ca)

def _rpoly(p, cx, cy, pts, ang, c):
    p.poly([_rot(cx, cy, x, y, ang) for x, y in pts], c)

def _rrect(p, cx, cy, x1, y1, x2, y2, ang, c):
    _rpoly(p, cx, cy, [(x1, y1), (x2, y1), (x2, y2), (x1, y2)], ang, c)

def _rellipse(p, cx, cy, ox, oy, rx, ry, ang, c):
    pts = []
    for i in range(28):
        a = i * 6.2832 / 28
        pts.append((ox + math.cos(a)*rx, oy + math.sin(a)*ry))
    _rpoly(p, cx, cy, pts, ang, c)

def _rline(p, cx, cy, pts, ang, c, w=3):
    p.line([_rot(cx, cy, x, y, ang) for x, y in pts], c, w)

def _glow_core(p, cx, cy, r, outer="#ff3c46", mid="#ff7a4a", inner="#ffe27a"):
    p.e(cx, cy, r*1.55, r*1.55, C(outer, 65))
    p.e(cx, cy, r*1.22, r*1.22, C(outer, 130))
    p.e(cx, cy, r, r, C(outer))
    p.e(cx, cy, r*.72, r*.72, C(mid))
    p.e(cx, cy, r*.44, r*.44, C(inner))
    p.e(cx-r*.28, cy-r*.3, r*.24, r*.3, C("#ffffff", 240))
    p.d.ellipse([cx-r, cy-r, cx+r, cy+r], outline=C("#7a1020"), width=max(2, int(r*.14)))

def td_soldier_sheet(name, suit, suit_d, suit_l, band, pack):
    """8 khung 56x56, hướng: phải, dưới-phải, dưới, dưới-trái, trái,
    trên-trái, trên, trên-phải (góc màn hình 0,45,...,315 độ)."""
    sheet = P(56*8, 56)
    for f in range(8):
        ang = math.radians(f*45)
        p = P(56, 56); cx = cy = 28
        p.e(cx, cy+3, 19, 15, C("#000000", 70))                    # bóng
        for sgn in (-1, 1):                                        # chân + giày
            _rline(p, cx, cy, [(-4, sgn*6), (-12, sgn*10)], ang, C("#10150f"), 10)
            _rline(p, cx, cy, [(-4, sgn*6), (-12, sgn*10)], ang, suit_d, 7)
            _rrect(p, cx, cy, -19, sgn*10-4, -9, sgn*10+4, ang, C("#1c1c1c"))
            _rrect(p, cx, cy, -19, sgn*10-4, -15, sgn*10+4, ang, C("#4a4a4a"))
        _rellipse(p, cx, cy, -13, 0, 8, 11, ang, C("#10150f"))     # ba lô sau lưng
        _rellipse(p, cx, cy, -13, 0, 7, 10, ang, pack)
        _rellipse(p, cx, cy, -15, 0, 4, 7, ang, shade(pack, 1.3))
        _rrect(p, cx, cy, -18, -4, -12, 4, ang, shade(pack, .65))
        _rellipse(p, cx, cy, 0, 0, 14, 16, ang, C("#10150f"))      # viền thân
        _rellipse(p, cx, cy, 0, 0, 13, 15, ang, suit)              # áo giáp
        _rellipse(p, cx, cy, 3, 0, 9, 11, ang, suit_l)
        _rrect(p, cx, cy, -6, -13, -2, 13, ang, shade(suit, .55))  # dây đai
        _rrect(p, cx, cy, -6, -3, -2, 3, ang, C("#c8a24a"))
        for sgn in (-1, 1):                                        # đệm vai + tay
            _rellipse(p, cx, cy, 4, sgn*13, 7, 6, ang, suit_l)
            _rellipse(p, cx, cy, 5, sgn*14, 4, 3, ang, shade(suit_l, 1.4))
            _rline(p, cx, cy, [(5, sgn*12), (14, sgn*6)], ang, C("#10150f"), 10)
            _rline(p, cx, cy, [(5, sgn*12), (14, sgn*6)], ang, SKIN if sgn > 0 else SKIN_D, 7)
        # súng chỉ đúng hướng tiến, lệch sang bên phải thân
        _rrect(p, cx, cy, 7, 1, 22, 9, ang, C("#101216"))
        _rrect(p, cx, cy, 8, 2, 22, 8, ang, C("#26292e"))
        _rrect(p, cx, cy, 8, 2, 22, 5, ang, C("#5d6672"))
        _rrect(p, cx, cy, 21, 3, 27, 8, ang, C("#17191d"))         # nòng
        _rrect(p, cx, cy, 25, 2, 27, 9, ang, C("#454b54"))         # đầu nòng
        _rrect(p, cx, cy, 13, 8, 18, 13, ang, C("#1c1f24"))        # hộp đạn
        _rrect(p, cx, cy, 11, 0, 17, 3, ang, C("#33383f"))         # ống ngắm
        hx, hy = _rot(cx, cy, 14, 1, ang); p.e(hx, hy, 2, 2, C("#6ef3ff"))
        # đầu/mũ nhìn từ trên: mặt lộ phía trước, mũ + băng đô phía sau
        _rellipse(p, cx, cy, 4, 0, 8, 8, ang, C("#10150f"))
        _rellipse(p, cx, cy, 4, 0, 7, 7, ang, suit_d)              # mũ nhìn từ trên
        _rellipse(p, cx, cy, 2, -2, 4, 4, ang, suit_l)             # sáng mũ
        _rrect(p, cx, cy, 8, -5, 11, 5, ang, SKIN)                 # mặt lộ phía trước
        _rrect(p, cx, cy, -3, -7, 0, 7, ang, band)                 # băng đô
        _rrect(p, cx, cy, -3, -7, -2, 7, ang, shade(band, 1.5))
        _rpoly(p, cx, cy, [(-3, 3), (-11, 8), (-9, 11), (-3, 7)], ang, band)  # đuôi băng
        sheet.img.alpha_composite(p.img, (f*56, 0))
    save(sheet.img, name)

td_soldier_sheet("td_player.png", C("#1f7a6d"), C("#14473f"), C("#2fa08c"), C("#d63031"), C("#5a6e3a"))
td_soldier_sheet("td_runner.png", C("#6d7a2b"), C("#4c571e"), C("#93a63e"), C("#c84a3a"), C("#6e5a2e"))
td_soldier_sheet("td_shooter.png", C("#2b4a8a"), C("#1a2f5c"), C("#3f6ab8"), C("#22262e"), C("#37455e"))

def td_turret():
    p = P(64, 64)
    p.e(32, 36, 27, 24, C("#000000", 70))
    p.d.ellipse([5, 7, 59, 57], fill=C("#2c3850"))                 # đế tròn
    p.d.ellipse([8, 10, 56, 54], fill=C("#4a5468"))
    p.d.ellipse([12, 13, 52, 50], fill=C("#67758c"))
    for k in range(8):                                             # bu lông quanh đế
        a = k*6.2832/8 + .39
        p.e(32+math.cos(a)*21, 32+math.sin(a)*19, 3, 3, C("#2c3850"))
        p.e(31+math.cos(a)*21, 31+math.sin(a)*19, 1, 1, C("#aab6c8"))
    for k in range(4): p.r(14+k*10, 14, 6, 5, C("#2c3850", 170))   # khe tản nhiệt
    p.e(32, 30, 17, 16, C("#67758c")); p.e(26, 24, 10, 8, C("#8d99ae"))  # tháp pháo
    p.e(32, 30, 11, 10, C("#4a5468"))
    p.r(26, 34, 12, 26, C("#101216"))                              # nòng xuống (vẽ trên tháp)
    p.r(27, 34, 10, 26, C("#26292e")); p.r(27, 34, 4, 26, C("#5d6672"))
    p.r(25, 54, 14, 9, C("#14161a")); p.r(25, 54, 14, 3, C("#454b54"))
    for k in range(3): p.r(29, 40+k*6, 6, 3, C("#101216"))
    p.e(32, 29, 7, 7, C("#ff5a5a")); p.e(30, 27, 2, 2, C("#ffd9d9"))     # mắt cảm biến
    p.line([(16, 44), (10, 54)], C("#c8a24a"), 4)
    p.e(48, 18, 4, 4, C("#ffb347")); p.r(46, 20, 4, 6, C("#2c3850"))
    save(p.img, "td_turret.png")

def _tracks(p, x, y, w, h):
    p.r(x, y, w, h, C("#22262e")); p.r(x, y, 4, h, C("#454b54")); p.r(x+w-4, y, 4, h, C("#14161a"))
    for ty in range(y+4, y+h-3, 9):
        p.r(x+2, ty, w-4, 4, C("#3a4048")); p.r(x+2, ty, w-4, 1, C("#5d6672"))
    for ty in range(y+10, y+h-6, 18):
        p.e(x+w/2, ty, w*.28, w*.28, C("#2c333e")); p.e(x+w/2, ty, 2, 2, C("#8d99ae"))

def td_tank():
    p = P(96, 80)
    p.e(48, 43, 45, 35, C("#000000", 70))
    _tracks(p, 5, 6, 20, 68); _tracks(p, 71, 6, 20, 68)
    p.poly([(24, 8), (72, 8), (78, 34), (74, 72), (22, 72), (18, 34)], C("#4c571e"))
    p.poly([(27, 11), (69, 11), (73, 34), (70, 69), (26, 69), (23, 34)], C("#6d7a2b"))
    p.poly([(26, 56), (70, 56), (70, 69), (26, 69)], C("#93a63e"))  # giáp trước (dưới)
    p.r(28, 14, 40, 8, C("#4c571e"))                                # khoang động cơ
    for k in range(5): p.r(31+k*8, 16, 5, 4, C("#2c3a20"))
    p.speckle(28, 26, 40, 40, [C("#5d6b26"), C("#7d8f34")], 46, 2)
    p.e(48, 38, 21, 19, C("#5d6b26")); p.e(41, 31, 12, 9, C("#93a63e"))  # tháp pháo
    p.e(48, 38, 13, 11, C("#6d7a2b"))
    p.r(43, 40, 11, 36, C("#101216"))                              # nòng xuống (vẽ trên tháp)
    p.r(44, 40, 9, 36, C("#26292e")); p.r(44, 40, 3, 36, C("#5d6672"))
    p.r(42, 70, 13, 9, C("#14161a")); p.r(42, 70, 13, 3, C("#454b54"))
    p.e(42, 34, 6, 6, C("#4c571e")); p.e(42, 34, 3, 3, C("#2c3a20"))    # nắp hầm
    p.r(52, 28, 9, 6, C("#37455e")); p.e(56, 31, 2, 2, C("#6ef3ff"))    # kính ngắm
    p.e(31, 64, 4, 4, C("#ffd97a")); p.e(65, 64, 4, 4, C("#ffd97a"))    # đèn
    p.r(30, 47, 8, 12, C("#c84a3a")); p.r(58, 47, 8, 12, C("#c84a3a"))  # dấu hiệu
    save(p.img, "td_tank.png")

def td_hopper():
    p = P(56, 56)
    p.e(28, 31, 24, 20, C("#000000", 70))
    for sgn in (-1, 1):                                            # chân nhảy hai bên
        p.limb(28+sgn*15, 22, 28+sgn*25, 34, 8, C("#2e7d43"))
        p.limb(28+sgn*25, 34, 28+sgn*20, 47, 7, C("#2e7d43"))
        for k in range(3):
            p.poly([(28+sgn*(14+k*5), 50), (28+sgn*(17+k*5), 55), (28+sgn*(20+k*5), 50)], C("#c9ffd9"))
    for k in range(7):                                             # gai quanh lưng
        a = math.radians(200 + k*23)
        bx, by = 28+math.cos(a)*19, 27+math.sin(a)*17
        p.poly([(bx-4, by), (28+math.cos(a)*27, 27+math.sin(a)*25), (bx+4, by)], C("#2e7d43"))
    p.e(28, 28, 21, 20, C("#59c46a")); p.e(21, 20, 12, 10, C("#7ed492"))
    p.e(28, 38, 13, 9, C("#49a05e"))
    p.speckle(13, 14, 30, 26, [C("#49a05e"), C("#7ed492"), C("#2e7d43")], 34, 2)
    for ex in (19, 37):                                            # mắt phía trước (dưới)
        p.e(ex, 40, 7, 7, C("#ffffff")); p.e(ex, 42, 4, 4, C("#c2183f")); p.e(ex+1, 40, 1, 1, C("#ffffff"))
    p.d.arc([19, 40, 37, 54], 15, 165, fill=C("#1e5c2e"), width=3)  # miệng
    for k in range(4):
        p.poly([(21+k*4, 48), (23+k*4, 53), (25+k*4, 48)], C("#ffffff"))
    p.e(28, 24, 5, 5, C("#7dff9a", 210)); p.e(28, 24, 2, 2, C("#eaffea"))
    save(p.img, "td_hopper.png")

def td_spitter():
    p = P(64, 64)
    p.e(32, 35, 27, 24, C("#000000", 70))
    for k in range(6):                                             # xúc tu/chân quanh thân
        a = math.radians(k*60 + 25)
        x1, y1 = 32+math.cos(a)*17, 31+math.sin(a)*16
        x2, y2 = 32+math.cos(a)*29, 31+math.sin(a)*28
        p.limb(x1, y1, x2, y2, 8, C("#5e2b96")); p.e(x2, y2, 4, 4, C("#7d3fa0"))
    for k in range(8):                                             # gai lưng
        a = math.radians(185 + k*24)
        bx, by = 32+math.cos(a)*20, 30+math.sin(a)*19
        p.poly([(bx-4, by), (32+math.cos(a)*30, 30+math.sin(a)*28), (bx+4, by)], C("#5e2b96"))
    p.e(32, 31, 23, 22, C("#8a4fd0")); p.e(24, 22, 13, 11, C("#a678e8"))
    p.e(32, 42, 15, 11, C("#7d3fa0"))
    p.speckle(15, 15, 34, 32, [C("#7d3fa0"), C("#a678e8")], 40, 2)
    for px, py in [(18, 24), (46, 24), (22, 40), (42, 40)]:        # túi độc phát sáng
        p.e(px, py, 6, 6, C("#7dff9a", 90)); p.e(px, py, 4, 4, C("#59d98a")); p.e(px-1, py-1, 1, 1, C("#c9ffd9"))
    for ex in (23, 41):                                            # mắt
        p.e(ex, 38, 6, 6, C("#7dff9a")); p.e(ex, 40, 3, 3, C("#12351e"))
    p.poly([(26, 44), (38, 44), (35, 60), (29, 60)], C("#5e2b96"))  # vòi phun xuống
    p.e(32, 58, 6, 5, C("#c2183f")); p.e(32, 58, 3, 3, C("#7a1020"))
    p.e(32, 59, 2, 2, C("#7dff9a"))
    save(p.img, "td_spitter.png")

td_turret(); td_tank(); td_hopper(); td_spitter()

def td_floors_walls():
    # sàn căn cứ kim loại 128x128, lát lặp được (panel 64, chi tiết trong ô)
    p = P(128, 128)
    p.r(0, 0, 128, 128, C("#3a4152"))
    for gy in range(2):
        for gx in range(2):
            x, y = gx*64, gy*64
            base = C("#46536b") if (gx+gy) % 2 else C("#3f4c63")
            p.r(x+2, y+2, 60, 60, base)
            p.r(x+2, y+2, 60, 5, shade(base, 1.3)); p.r(x+2, y+57, 60, 5, shade(base, .65))
            p.r(x+10, y+12, 44, 40, shade(base, .85))
            p.r(x+10, y+12, 44, 4, shade(base, 1.18))
            for rx, ry in [(7, 7), (57, 7), (7, 57), (57, 57)]:
                p.e(x+rx, y+ry, 3, 3, C("#222e42")); p.e(x+rx-1, y+ry-1, 1, 1, C("#aab6c8"))
            for k in range(3): p.r(x+18, y+24+k*9, 28, 4, C("#2a3549", 180))  # khe gió
    p.r(0, 0, 128, 3, C("#222e42")); p.r(0, 64, 128, 3, C("#222e42"))
    p.r(0, 0, 3, 128, C("#222e42")); p.r(64, 0, 3, 128, C("#222e42"))
    p.speckle(8, 8, 112, 112, [C("#54687f"), C("#2a3549")], 90, 2)
    save(p.img, "td_floor1.png")
    # sàn tổ alien 128x128: mạch nối liền mép trái-phải/trên-dưới để lát lặp
    p = P(128, 128)
    p.r(0, 0, 128, 128, C("#33204a"))
    for cx, cy, r in [(32, 32, 30), (96, 32, 30), (32, 96, 30), (96, 96, 30), (64, 64, 26)]:
        p.e(cx, cy, r, r*.82, C("#3d2458")); p.e(cx-8, cy-8, r*.55, r*.42, C("#472a63"))
    for yy in (32, 96):                                            # mạch ngang qua mép
        p.line([(0, yy), (32, yy-9), (64, yy+6), (96, yy-7), (128, yy)], C("#be5ae6", 170), 5)
        p.line([(0, yy), (32, yy-9), (64, yy+6), (96, yy-7), (128, yy)], C("#7d3fa0"), 2)
    for xx in (32, 96):                                            # mạch dọc qua mép
        p.line([(xx, 0), (xx-8, 32), (xx+7, 64), (xx-6, 96), (xx, 128)], C("#be5ae6", 150), 5)
    for px, py in [(32, 32), (96, 32), (32, 96), (96, 96), (64, 64)]:  # túi trứng
        p.e(px, py, 13, 16, C("#7dff9a", 70)); p.e(px, py, 9, 12, C("#59d98a", 200))
        p.e(px-3, py-5, 3, 4, C("#c9ffd9"))
    p.speckle(8, 8, 112, 112, [C("#472a63"), C("#52236e"), C("#7d3fa0")], 110, 3)
    save(p.img, "td_floor4.png")
    # tường kim loại 64x64 (kín ô)
    p = P(64, 64)
    p.r(0, 0, 64, 64, C("#2c3850")); p.r(3, 3, 58, 58, C("#4a5468"))
    p.r(3, 3, 58, 9, C("#8d99ae")); p.r(3, 52, 58, 9, C("#222e42"))
    p.r(3, 3, 8, 58, C("#67758c")); p.r(53, 3, 8, 58, C("#37455e"))
    p.r(14, 15, 36, 34, C("#3c4a63")); p.r(14, 15, 36, 5, C("#54687f"))
    for k in range(3): p.r(19, 26+k*8, 26, 4, C("#222e42"))
    for rx, ry in [(8, 8), (56, 8), (8, 56), (56, 56)]:
        p.e(rx, ry, 3, 3, C("#aab6c8")); p.e(rx, ry, 1, 1, C("#2c3850"))
    for k in range(4):
        p.poly([(4+k*16, 61), (12+k*16, 61), (8+k*16, 54), (0+k*16, 54)],
               C("#e8b93a" if k % 2 else "#22262e"))
    save(p.img, "td_wall1.png")
    # tường tổ alien 64x64 (kín ô)
    p = P(64, 64)
    p.r(0, 0, 64, 64, C("#2c1145"))
    p.e(32, 32, 31, 31, C("#52236e")); p.e(24, 23, 19, 17, C("#6d3496"))
    p.e(42, 42, 16, 14, C("#3a1450"))
    p.line([(0, 18), (22, 28), (42, 20), (64, 30)], C("#be5ae6", 180), 5)
    p.line([(14, 64), (26, 40), (20, 16), (30, 0)], C("#be5ae6", 140), 4)
    for px, py in [(20, 42), (46, 22), (38, 48)]:
        p.e(px, py, 8, 10, C("#7dff9a", 80)); p.e(px, py, 5, 7, C("#59d98a")); p.e(px-2, py-3, 2, 2, C("#c9ffd9"))
    for k in range(5):                                             # gai mép trên
        p.poly([(4+k*13, 8), (10+k*13, 0), (16+k*13, 8)], C("#7d3fa0"))
    p.speckle(6, 6, 52, 52, [C("#472a63"), C("#7d3fa0")], 46, 3)
    save(p.img, "td_wall4.png")
    # thùng hàng nhìn từ trên 56x56
    p = P(56, 56)
    p.r(4, 6, 48, 47, C("#000000", 80))
    p.r(3, 3, 50, 50, C("#5a4030")); p.r(6, 6, 44, 44, C("#7a5638"))
    for k in range(4):
        p.r(6, 6+k*11, 44, 9, C("#8a6544" if k % 2 else "#7a5638"))
        p.r(6, 6+k*11, 44, 3, C("#a67c52"))
    p.line([(8, 8), (48, 48)], C("#4a3826"), 7); p.line([(48, 8), (8, 48)], C("#4a3826"), 7)
    p.line([(8, 8), (48, 48)], C("#966f45"), 3); p.line([(48, 8), (8, 48)], C("#966f45"), 3)
    p.r(3, 3, 50, 5, C("#966f45")); p.r(3, 48, 50, 5, C("#4a3826"))
    p.r(3, 3, 5, 50, C("#845c36")); p.r(48, 3, 5, 50, C("#4a3826"))
    for rx, ry in [(9, 9), (47, 9), (9, 47), (47, 47)]:
        p.e(rx, ry, 3, 3, C("#2c1e10")); p.e(rx-1, ry-1, 1, 1, C("#c8a24a"))
    p.e(28, 28, 8, 8, C("#d63031")); p.e(28, 28, 5, 5, C("#ffd94d"))  # dấu sơn giữa thùng
    save(p.img, "td_crate.png")

td_floors_walls()

def td_boss_tank():
    p = P(260, 200)
    p.e(130, 106, 124, 88, C("#000000", 80))
    _tracks(p, 12, 18, 44, 164); _tracks(p, 204, 18, 44, 164)
    p.poly([(52, 16), (208, 16), (222, 70), (214, 184), (46, 184), (38, 70)], C("#37455e"))
    p.poly([(58, 22), (202, 22), (213, 70), (206, 178), (54, 178), (47, 70)], C("#4a5468"))
    p.poly([(54, 146), (206, 146), (206, 178), (54, 178)], C("#67758c"))  # giáp trước
    for k in range(6):
        px = 58 + k*25
        p.poly([(px, 178), (px+13, 178), (px+6, 162), (px-7, 162)],
               C("#e8b93a" if k % 2 else "#22262e"))
    p.r(66, 30, 128, 24, C("#37455e"))                             # khoang động cơ
    for k in range(6): p.r(73+k*21, 36, 14, 12, C("#1c2635"))
    for gx in (74, 186):                                           # tháp pháo đôi, nòng xuống
        p.e(gx, 96, 34, 31, C("#54687f")); p.e(gx-11, 85, 19, 14, C("#8d99ae"))
        p.e(gx, 96, 22, 19, C("#46536b"))
        p.r(gx-9, 100, 19, 74, C("#101216"))                       # nòng xuống (vẽ trên tháp)
        p.r(gx-8, 100, 17, 74, C("#26292e")); p.r(gx-8, 100, 6, 74, C("#5d6672"))
        p.r(gx-12, 166, 25, 16, C("#14161a")); p.r(gx-12, 166, 25, 5, C("#454b54"))
        for k in range(3): p.r(gx-5, 120+k*16, 11, 5, C("#101216"))
        p.e(gx-12, 88, 8, 8, C("#37455e")); p.e(gx-12, 88, 4, 4, C("#1c2635"))
        p.e(gx+13, 108, 6, 6, C("#ff5a5a")); p.e(gx+11, 106, 2, 2, C("#ffd9d9"))
    p.speckle(62, 60, 136, 112, [C("#3c4a63"), C("#5d6b82")], 130, 3)
    for rx in range(66, 200, 22):
        p.e(rx, 62, 3, 3, C("#aab6c8")); p.e(rx, 140, 3, 3, C("#2c3850"))
    p.r(112, 58, 36, 14, C("#c84a3a")); p.r(112, 58, 36, 4, C("#ff7a7a"))  # dấu hiệu
    _glow_core(p, 130, 104, 19)                                    # lõi yếu giữa thân
    p.e(64, 168, 6, 6, C("#ffd97a")); p.e(196, 168, 6, 6, C("#ffd97a"))
    save(p.img, "td_boss_tank.png")

def td_boss_alien():
    p = P(260, 220)
    p.e(130, 116, 122, 94, C("#000000", 80))
    for k in range(10):                                            # xúc tu quanh thân
        a = math.radians(k*36 + 12)
        x1, y1 = 130+math.cos(a)*72, 108+math.sin(a)*62
        x2, y2 = 130+math.cos(a)*112, 108+math.sin(a)*96
        xm, ym = 130+math.cos(a+.35)*98, 108+math.sin(a+.35)*84
        p.line([(x1, y1), (xm, ym), (x2, y2)], C("#2c0f42"), 21)
        p.line([(x1, y1), (xm, ym), (x2, y2)], C("#52236e"), 15)
        for t in (.35, .6, .85):
            p.e(x1+(x2-x1)*t, y1+(y2-y1)*t, 4, 4, C("#7dff9a", 210))
        p.e(x2, y2, 8, 8, C("#7d3fa0"))
    for k in range(12):                                            # gai lưng
        a = math.radians(190 + k*15)
        bx, by = 130+math.cos(a)*80, 106+math.sin(a)*68
        p.poly([(bx-8, by), (130+math.cos(a)*104, 106+math.sin(a)*90), (bx+8, by)], C("#3a1450"))
    p.e(130, 108, 92, 78, C("#52236e")); p.e(104, 82, 56, 44, C("#6d3496"))
    p.e(130, 142, 62, 42, C("#472a63"))
    p.speckle(58, 48, 144, 118, [C("#472a63"), C("#7d3fa0"), C("#8a4fd0")], 170, 3)
    for k in range(4):                                             # mạch phát sáng
        p.line([(56+k*10, 150-k*22), (96, 122-k*8), (118, 108)], C("#be5ae6", 160), 4)
        p.line([(204-k*10, 150-k*22), (164, 122-k*8), (142, 108)], C("#be5ae6", 160), 4)
    for px, py in [(72, 76), (188, 76), (66, 140), (194, 140)]:    # túi trứng
        p.e(px, py, 17, 21, C("#7dff9a", 75)); p.e(px, py, 11, 15, C("#59d98a"))
        p.e(px-4, py-6, 4, 5, C("#c9ffd9"))
    for ex, ey, r in [(92, 66, 13), (168, 66, 13), (130, 50, 10)]:  # mắt
        p.e(ex, ey, r, r, C("#7dff9a")); p.e(ex, ey+3, r*.5, r*.62, C("#12351e"))
        p.e(ex-r*.3, ey-r*.3, 3, 3, C("#ffffff"))
    p.d.arc([88, 140, 172, 196], 12, 168, fill=C("#2c0f42"), width=7)  # miệng dưới
    for k in range(7):
        tx = 96 + k*11
        p.poly([(tx, 172), (tx+5, 188), (tx+10, 172)], C("#eaffea"))
    _glow_core(p, 130, 108, 20)   # lõi yếu giữa thân
    save(p.img, "td_boss_alien.png")

td_boss_tank(); td_boss_alien()

def boss_heli():
    """Trực thăng tấn công nhìn ngang, mũi hướng trái, lõi sáng trái-giữa thân."""
    p = P(280, 220)
    p.line([(18, 34), (262, 22)], C("#22262e"), 7)                 # cánh quạt chính
    p.line([(30, 52), (250, 62)], C("#37455e", 190), 5)
    p.poly([(18, 34), (52, 30), (52, 40)], C("#454b54"))
    p.poly([(262, 22), (228, 20), (228, 30)], C("#454b54"))
    p.r(132, 34, 12, 34, C("#2c333e")); p.e(138, 38, 11, 9, C("#4a5468"))  # trục quạt
    p.poly([(150, 92), (252, 78), (266, 88), (254, 100), (156, 116)], C("#4c571e"))  # đuôi
    p.poly([(150, 92), (252, 78), (254, 88), (156, 104)], C("#6d7a2b"))
    p.poly([(244, 82), (262, 44), (274, 46), (266, 96), (250, 100)], C("#5d6b26"))  # cánh đuôi
    p.poly([(250, 98), (272, 118), (262, 128), (246, 108)], C("#4c571e"))
    p.line([(258, 58), (258, 92)], C("#22262e"), 5)                # quạt đuôi
    p.line([(246, 75), (270, 75)], C("#37455e", 200), 4)
    p.e(258, 75, 6, 6, C("#2c333e")); p.e(258, 75, 3, 3, C("#c84a3a"))
    p.r(196, 84, 34, 9, C("#c84a3a"))                              # dấu hiệu trên đuôi
    # thân chính
    p.poly([(34, 118), (52, 82), (96, 64), (150, 66), (172, 88), (168, 132),
            (132, 154), (70, 154), (40, 140)], C("#4c571e"))
    p.poly([(52, 82), (96, 64), (150, 66), (158, 84), (70, 92), (44, 108)], C("#6d7a2b"))
    p.poly([(40, 140), (70, 154), (132, 154), (140, 140), (58, 134)], C("#37451a"))
    p.r(104, 58, 58, 22, C("#5d6b26")); p.r(104, 58, 58, 7, C("#93a63e"))  # khoang động cơ
    for k in range(4): p.r(112+k*13, 68, 8, 8, C("#2c3a20"))
    p.poly([(48, 116), (58, 86), (92, 74), (104, 84), (100, 118), (66, 126)], C("#1c3a4a"))  # buồng lái
    p.poly([(56, 108), (64, 88), (88, 80), (94, 90), (78, 108)], C("#57b6dd"))
    p.poly([(60, 104), (68, 90), (78, 86), (70, 104)], C("#bfeaff"))
    p.line([(100, 84), (100, 118)], C("#22262e"), 4)
    p.e(82, 100, 7, 8, C("#2b2118")); p.r(74, 106, 16, 12, C("#1f7a6d"))   # phi công mờ sau kính
    for k in range(3): p.line([(116+k*16, 88), (116+k*16, 140)], C("#37451a", 170), 3)
    p.speckle(108, 92, 52, 44, [C("#5d6b26"), C("#7d8f34")], 44, 3)
    # cánh phụ + cụm vũ khí hai bên thân
    p.poly([(112, 118), (176, 106), (182, 118), (120, 134)], C("#5d6b26"))
    p.poly([(112, 118), (176, 106), (178, 112), (118, 126)], C("#93a63e"))
    p.r(128, 132, 52, 24, C("#37455e")); p.r(128, 132, 52, 7, C("#67758c"))  # cụm tên lửa
    for k in range(3):
        p.e(136, 140+k*7, 5, 4, C("#14161a")); p.e(136, 140+k*7, 2, 2, C("#c84a3a"))
    p.r(84, 140, 40, 18, C("#2c333e")); p.r(84, 140, 40, 5, C("#54687f"))    # cụm súng
    p.line([(86, 152), (34, 164)], C("#26292e"), 9)                # súng mũi hướng trái
    p.line([(86, 150), (40, 161)], C("#454b54"), 3)
    p.r(24, 158, 14, 12, C("#14161a"))
    p.e(46, 128, 5, 5, C("#ffd97a")); p.e(46, 128, 2, 2, C("#fff7d6"))      # đèn mũi
    # càng đáp
    p.limb(78, 152, 66, 184, 7, C("#2c333e")); p.limb(140, 152, 152, 184, 7, C("#2c333e"))
    p.line([(38, 190), (176, 190)], C("#22262e"), 8)
    p.line([(38, 187), (176, 187)], C("#54687f"), 3)
    _glow_core(p, 94, 130, 12)                                     # lõi yếu trái-giữa thân
    save(p.img, "boss_heli.png")

boss_heli()

def v3_traps_pickup():
    # cột lửa dọc 48x96: gốc lửa ở dưới, ngọn hướng lên
    p = P(48, 96)
    p.e(24, 90, 20, 6, C("#ff5a3c", 110))
    p.poly([(6, 94), (10, 52), (4, 34), (16, 52), (20, 14), (26, 40), (34, 6),
            (36, 44), (44, 30), (40, 62), (42, 94)], C("#ff5a3c", 215))
    p.poly([(12, 94), (15, 58), (12, 42), (21, 56), (25, 26), (30, 52),
            (37, 40), (35, 70), (36, 94)], C("#ff9a3d", 235))
    p.poly([(17, 94), (20, 66), (24, 44), (29, 66), (31, 94)], C("#ffe27a"))
    p.poly([(21, 94), (24, 72), (27, 94)], C("#fff7d6"))
    for sx, sy in [(8, 70), (40, 78), (14, 30), (36, 22)]:
        p.e(sx, sy, 3, 5, C("#ffb347", 220))
    save(p.img, "flame.png")
    # chông 64x32 trên đế kim loại
    p = P(64, 32)
    p.r(0, 24, 64, 8, C("#2c3850")); p.r(0, 24, 64, 3, C("#67758c"))
    for k in range(4):
        x = 3 + k*16
        p.poly([(x, 26), (x+7, 2), (x+14, 26)], C("#8d99ae"))
        p.poly([(x+7, 2), (x+14, 26), (x+7, 26)], C("#54687f"))
        p.poly([(x+5, 14), (x+7, 2), (x+8, 14)], C("#d7e2f0"))
        p.e(x+7, 28, 2, 2, C("#aab6c8"))
    save(p.img, "spike.png")
    # đạn hyper 40x40: đầu đạn có chữ H phát sáng
    p = P(40, 40)
    p.e(20, 20, 19, 19, C("#ffd94d", 70)); p.e(20, 20, 15, 15, C("#ffd94d", 60))
    p.poly([(13, 30), (6, 38), (14, 38)], C("#c84a3a"))
    p.poly([(27, 30), (34, 38), (26, 38)], C("#c84a3a"))
    p.poly([(20, 2), (28, 12), (28, 34), (12, 34), (12, 12)], C("#e8edf2"))
    p.poly([(20, 2), (28, 12), (28, 34), (20, 34)], C("#aab6c8"))
    p.poly([(20, 2), (24, 9), (16, 9)], C("#d63031"))
    p.r(12, 26, 16, 5, C("#d63031")); p.r(12, 26, 16, 2, C("#ff7a7a"))
    p.r(15, 14, 4, 11, C("#ffd94d")); p.r(22, 14, 4, 11, C("#ffd94d"))  # chữ H
    p.r(15, 18, 11, 4, C("#ffd94d"))
    p.r(16, 15, 2, 9, C("#fff7d6")); p.r(23, 15, 2, 9, C("#fff7d6"))
    save(p.img, "hyper.png")

v3_traps_pickup()

# ================================================================ v4
# Art gốc vẽ bằng code, lấy cảm hứng bảng màu/bố cục game run-and-gun
# 8-bit (nền đen, màu phẳng bão hoà, viền đen dày, pixel thô) — không
# sao chép sprite nào. Phần này ghi đè các asset cần làm lại và thêm
# asset mới cho 8 màn, giữ nguyên tên/kích thước/khung hình cũ.
INK = C("#0a0a12")
SKIN_L, SKIN_M, SKIN_DD = C("#ffd2a8"), C("#eda06a"), C("#c46a34")

def v4_pix(img, f):
    if f <= 1: return img
    w, h = img.size
    return img.resize((max(1, w//f), max(1, h//f)), Image.NEAREST).resize((w, h), Image.NEAREST)

def v4_save(img, name, pix=0):
    if pix: img = v4_pix(img, pix)
    save(img, name)

def v4_poly(p, pts, c, w=3, outline=None):
    p.d.polygon(pts, fill=c, outline=outline or INK, width=w)

def v4_rect(p, x, y, w, h, c, ow=3, outline=None):
    p.d.rectangle([x, y, x+w-1, y+h-1], fill=c, outline=outline or INK, width=ow)

def v4_ell(p, cx, cy, rx, ry, c, ow=3, outline=None):
    p.d.ellipse([cx-rx, cy-ry, cx+rx, cy+ry], fill=c, outline=outline or INK, width=ow)

def v4_dither(p, x, y, w, h, c, step=6, s=3):
    for yy in range(int(y), int(y+h), step):
        for xx in range(int(x)+((yy//step) % 2)*(step//2), int(x+w), step):
            p.r(xx, yy, s, s, c)

# ---------------------------------------------------------------- người chơi v4
def v4_soldier(p, ox, oy, pants, pants_d, pants_l, band, legs, lean=0, phase=0):
    """Lính cơ bắp cởi trần, cao ~68px, gốc giữa bàn chân. Vai trước ở
    (ox+7, oy-47) khớp shoulder() trong Player.ts."""
    # tay sau (sau lưng, tối hơn)
    p.limb(ox-4+lean, oy-47, ox-13+lean, oy-36, 9, SKIN_DD)
    p.limb(ox-13+lean, oy-36, ox-6+lean, oy-27, 8, SKIN_DD)
    p.e(ox-5+lean, oy-26, 4, 4, SKIN_DD)
    # chân: đùi to, ống quần, giày
    for li in (1, 0):
        kx, ky, fx, fy = legs[li]
        c = pants_d if li else pants
        p.limb(ox+lean//2, oy-31, ox+kx, oy+ky, 12, c)
        p.limb(ox+kx, oy+ky, ox+fx, oy+fy-3, 10, pants_d if li else pants_l)
        p.r(ox+kx-5, oy+ky-3, 10, 4, shade(c, 1.25))          # sáng đầu gối
        p.r(ox+fx-5, oy+fy-6, 16, 6, C("#181818"))             # giày
        p.r(ox+fx-5, oy+fy-6, 16, 2, C("#4d4d4d"))
        p.r(ox+fx+7, oy+fy-3, 4, 3, C("#000000"))
    # thân cởi trần: ngực rộng, eo hẹp
    lx = lean
    v4_poly(p, [(ox-11+lx, oy-51), (ox+5+lx, oy-54), (ox+13+lx, oy-45),
                (ox+10+lx, oy-32), (ox+7+lx, oy-27), (ox-8+lx, oy-27),
                (ox-11+lx, oy-38)], SKIN_M, 3)
    v4_poly(p, [(ox-11+lx, oy-51), (ox-4+lx, oy-53), (ox-4+lx, oy-27),
                (ox-8+lx, oy-27), (ox-11+lx, oy-38)], SKIN_DD, 0, SKIN_DD)
    v4_poly(p, [(ox+3+lx, oy-53), (ox+13+lx, oy-45), (ox+11+lx, oy-38),
                (ox+2+lx, oy-40)], SKIN_L, 0, SKIN_L)         # ngực sáng
    p.line([(ox+1+lx, oy-41), (ox+11+lx, oy-43)], SKIN_DD, 2)  # rãnh ngực
    for i in range(2):                                          # cơ bụng
        p.r(ox+lx, oy-37+i*5, 7, 3, SKIN_L)
    # dây đạn chéo ngực (mảnh, đạn nhỏ)
    p.line([(ox-9+lx, oy-50), (ox+8+lx, oy-30)], C("#4a2f16"), 5)
    for t in (.2, .42, .64, .84):
        bx, by = ox-9+lx+17*t, oy-50+20*t
        p.r(bx-1, by-2, 3, 5, C("#c89830")); p.r(bx-1, by-2, 3, 1, C("#fff0b0"))
    # thắt lưng + túi
    v4_rect(p, ox-10+lx, oy-30, 20, 6, C("#2e1c0e"), 2)
    p.r(ox-1+lx, oy-29, 7, 4, C("#c89830"))
    p.r(ox-13+lx, oy-25, 7, 8, C("#5a3d22")); p.r(ox+7+lx, oy-25, 7, 8, C("#5a3d22"))
    # đầu: tóc đen, băng đô màu quần, mặt nghiêng
    hx, hy = ox+2+lx, oy-69
    p.r(hx-2, hy+14, 8, 6, SKIN_DD)                            # cổ
    v4_poly(p, [(hx-7, hy+3), (hx+6, hy+2), (hx+9, hy+8), (hx+7, hy+15),
                (hx+2, hy+17), (hx-5, hy+15), (hx-8, hy+9)], SKIN_M, 3)
    p.poly([(hx+7, hy+9), (hx+12, hy+11), (hx+7, hy+13)], SKIN_M)  # mũi
    p.r(hx+3, hy+9, 3, 3, C("#101010"))                        # mắt
    p.r(hx+1, hy+6, 7, 2, C("#20140a"))                        # mày
    p.r(hx-4, hy+10, 3, 4, SKIN_DD)                            # tai
    p.r(hx+4, hy+15, 5, 2, SKIN_DD)                            # miệng/hàm
    v4_poly(p, [(hx-8, hy+6), (hx-7, hy), (hx+2, hy-2), (hx+9, hy+1),
                (hx+9, hy+6)], C("#1c1208"), 2)               # tóc
    p.r(hx-3, hy-1, 8, 2, C("#4a2f16"))
    p.r(hx-9, hy+4, 19, 5, band); p.r(hx-9, hy+4, 19, 2, shade(band, 1.5))  # băng đô
    wav = math.sin(phase)*3
    v4_poly(p, [(hx-8, hy+5), (hx-21, hy+2+wav), (hx-20, hy+7+wav), (hx-8, hy+8)], band, 2)
    v4_poly(p, [(hx-8, hy+8), (hx-18, hy+12-wav), (hx-16, hy+16-wav), (hx-7, hy+11)],
            shade(band, .75), 2)
    # vai trước (tay+súng là sprite riêng chồng lên)
    v4_ell(p, ox+7+lx, oy-46, 7, 7, SKIN_M, 3)
    p.e(ox+5+lx, oy-49, 3, 3, SKIN_L)

def v4_jump_tuck(p, ox, oy, pants, pants_d, pants_l, band):
    """Khung nhảy co người ôm gối, khối người ở giữa khung để parent xoay
    làm nhào lộn (somersault)."""
    # lưng cong + đầu cúi sát gối
    v4_poly(p, [(ox-18, oy-52), (ox+2, oy-60), (ox+16, oy-50), (ox+14, oy-34),
                (ox-2, oy-28), (ox-17, oy-36)], SKIN_M, 3)
    v4_poly(p, [(ox-18, oy-52), (ox-6, oy-58), (ox-4, oy-32), (ox-17, oy-36)],
            SKIN_DD, 0, SKIN_DD)
    p.line([(ox-12, oy-50), (ox+6, oy-40)], C("#4a2f16"), 6)   # dây đạn
    hx, hy = ox+13, oy-58
    v4_ell(p, hx, hy, 10, 10, SKIN_M, 3)
    v4_poly(p, [(hx-10, hy-2), (hx-6, hy-11), (hx+6, hy-11), (hx+11, hy-3),
                (hx+4, hy-1)], C("#1c1208"), 2)
    p.r(hx-10, hy-4, 21, 6, band); p.r(hx-10, hy-4, 21, 2, shade(band, 1.5))
    v4_poly(p, [(hx-9, hy-2), (hx-22, hy-8), (hx-20, hy-1), (hx-9, hy+2)], band, 2)
    p.r(hx+4, hy+3, 4, 4, C("#101010"))
    # đùi co sát ngực, ống chân gập, giày tucked dưới
    p.limb(ox-6, oy-30, ox+13, oy-34, 15, pants_d)
    p.limb(ox+13, oy-34, ox+4, oy-16, 12, pants_d)
    p.limb(ox-2, oy-26, ox+17, oy-28, 15, pants)
    p.limb(ox+17, oy-28, ox+9, oy-11, 12, pants_l)
    p.r(ox+11, oy-32, 11, 5, shade(pants, 1.3))
    p.r(ox-3, oy-19, 16, 6, C("#181818")); p.r(ox+2, oy-14, 16, 6, C("#181818"))
    p.r(ox+2, oy-14, 16, 2, C("#4d4d4d"))
    # tay ôm quanh ống chân
    p.limb(ox+8, oy-50, ox+19, oy-38, 10, SKIN_M)
    p.limb(ox+19, oy-38, ox+12, oy-24, 9, SKIN_M)
    p.e(ox+11, oy-23, 5, 5, SKIN_L)
    v4_rect(p, ox-14, oy-33, 20, 7, C("#2e1c0e"), 2)

def v4_player_sheet(name, prone_name, pants, pants_d, pants_l, band):
    idle = ((8, -18, 13, -1), (-7, -18, -13, -1))
    run = [((14, -20, 22, -1), (-10, -18, -21, -4)),
           ((12, -25, 10, -12), (-14, -17, -22, -1)),
           ((5, -22, -3, -2), (-7, -22, -13, -13)),
           ((-10, -18, -21, -4), (14, -20, 22, -1)),
           ((-14, -17, -22, -1), (12, -25, 10, -12)),
           ((-7, -22, -13, -13), (5, -22, -3, -2))]
    frames = [("idle", idle, 0), ("aimup", idle, -1), ("aimdiag", idle, 2)]
    frames += [("run%d" % i, run[i], 2) for i in range(6)]
    frames += [("jump", JUMP, 0), ("dead", JUMP, 0)]
    p = P(64*len(frames), 72)
    for i, (nm, legs, lean) in enumerate(frames):
        ox, oy = i*64+32, 70
        if nm == "jump":
            v4_jump_tuck(p, ox, oy, pants, pants_d, pants_l, band); continue
        if nm == "dead":
            tmp = P(72, 72)
            v4_soldier(tmp, 36, 70, pants, pants_d, pants_l, band, ((12,-24,18,-10),(-9,-22,-17,-15)), 0)
            rot = tmp.img.rotate(78, resample=Image.NEAREST, center=(36, 66))
            p.img.alpha_composite(rot, (i*64-4, 8)); continue
        bob = -2 if nm.startswith("run") and i % 2 else 0
        v4_soldier(p, ox, oy+bob, pants, pants_d, pants_l, band, legs, lean, phase=i*1.1)
    v4_save(p.img, name, pix=2)
    # nằm bắn 80x44: chân trái, đầu phải, lưng trần
    q = P(80, 44)
    q.limb(32, 35, 10, 39, 10, pants_d); q.limb(34, 27, 14, 25, 10, pants)
    q.r(0, 35, 13, 7, C("#181818")); q.r(4, 19, 13, 7, C("#181818"))
    q.r(4, 19, 13, 2, C("#4d4d4d"))
    v4_poly(q, [(28, 21), (52, 17), (59, 24), (55, 35), (31, 37)], SKIN_M, 3)
    v4_poly(q, [(28, 21), (40, 18), (42, 36), (31, 37)], SKIN_DD, 0, SKIN_DD)
    q.line([(32, 20), (52, 33)], C("#4a2f16"), 4)
    v4_rect(q, 25, 23, 8, 14, C("#2e1c0e"), 2)
    v4_ell(q, 66, 20, 9, 10, SKIN_M, 3)
    v4_poly(q, [(58, 16), (60, 9), (72, 9), (75, 15), (66, 17)], C("#1c1208"), 2)
    q.r(57, 13, 19, 5, band); q.r(57, 13, 19, 2, shade(band, 1.5))
    v4_poly(q, [(58, 15), (45, 11), (46, 17), (58, 19)], band, 2)
    q.r(69, 20, 3, 3, C("#101010")); q.r(71, 26, 4, 2, SKIN_DD)
    q.limb(53, 29, 66, 34, 8, SKIN_M)                            # tay chống/sẵn sàng
    v4_save(q.img, prone_name, pix=2)

v4_player_sheet("player.png", "player_prone.png",
                C("#1450c8"), C("#0a2e7a"), C("#2e7ae8"), C("#1450c8"))   # 1P quần xanh dương
v4_player_sheet("player2.png", "player2_prone.png",
                C("#d82e14"), C("#8a1408"), C("#f06828"), C("#d82e14"))   # 2P quần đỏ/cam

def v4_arm(name, band):
    p = P(64, 28)
    p.limb(6, 14, 24, 16, 13, SKIN_M)                           # bắp tay to
    v4_ell(p, 10, 13, 8, 8, SKIN_M, 3); p.e(8, 10, 4, 3, SKIN_L)
    p.r(16, 9, 6, 13, band); p.r(16, 9, 6, 3, shade(band, 1.5))  # vòng tay màu 1P/2P
    p.e(27, 16, 6, 6, SKIN_M)
    v4_rect(p, 20, 8, 26, 10, C("#22262e"), 2)                  # thân súng
    p.r(20, 8, 26, 3, C("#5d6672"))
    p.r(44, 10, 17, 6, C("#121418")); p.r(44, 10, 17, 2, C("#454b54"))
    p.r(58, 8, 5, 10, C("#0a0c10"))
    for k in range(3): p.r(32+k*6, 13, 3, 4, C("#0a0c10"))
    v4_poly(p, [(27, 18), (36, 18), (34, 27), (25, 27)], C("#181c22"), 2)  # hộp đạn
    p.r(24, 3, 11, 5, C("#33383f")); p.e(29, 5, 3, 3, C("#6ef3ff"))
    p.r(14, 10, 9, 8, C("#4a2f16"))
    v4_save(p.img, name, pix=2)

v4_arm("arm.png", C("#1450c8")); v4_arm("arm2.png", C("#d82e14"))

def v4_td_sheet(name, pants, pants_d, pants_l, band):
    """8 khung 56x56 nhìn từ trên: lưng trần, quần màu, băng đô."""
    sheet = P(56*8, 56)
    for f in range(8):
        ang = math.radians(f*45); p = P(56, 56); cx = cy = 28
        p.e(cx, cy+3, 19, 15, C("#000000", 80))
        for sgn in (-1, 1):
            _rline(p, cx, cy, [(-3, sgn*6), (-15, sgn*12)], ang, INK, 13)
            _rline(p, cx, cy, [(-3, sgn*6), (-15, sgn*12)], ang,
                   pants_d if sgn < 0 else pants_l, 11)
            _rrect(p, cx, cy, -23, sgn*12-4, -13, sgn*12+4, ang, C("#181818"))
            _rrect(p, cx, cy, -23, sgn*12-4, -19, sgn*12+4, ang, C("#4d4d4d"))
        _rellipse(p, cx, cy, -1, 0, 12, 14, ang, INK)           # viền thân
        _rellipse(p, cx, cy, -1, 0, 11, 13, ang, SKIN_M)        # lưng trần
        _rellipse(p, cx, cy, -4, 0, 7, 9, ang, SKIN_DD)
        _rellipse(p, cx, cy, 3, 0, 6, 8, ang, SKIN_L)
        _rline(p, cx, cy, [(-6, -10), (4, 10)], ang, C("#8a5a34"), 3)  # vệt lưng
        _rrect(p, cx, cy, -8, -13, -4, 13, ang, C("#2e1c0e"))   # thắt lưng
        for sgn in (-1, 1):
            _rellipse(p, cx, cy, 5, sgn*14, 7, 6, ang, SKIN_M)  # vai
            _rline(p, cx, cy, [(5, sgn*13), (15, sgn*6)], ang, INK, 11)
            _rline(p, cx, cy, [(5, sgn*13), (15, sgn*6)], ang,
                   SKIN if sgn > 0 else SKIN_DD, 8)
        _rrect(p, cx, cy, 7, 0, 25, 10, ang, C("#0a0c10"))      # súng hướng tiến
        _rrect(p, cx, cy, 8, 1, 25, 9, ang, C("#22262e"))
        _rrect(p, cx, cy, 8, 1, 25, 5, ang, C("#8a94a2"))
        _rrect(p, cx, cy, 24, 2, 29, 9, ang, C("#121418"))
        _rrect(p, cx, cy, 14, 8, 19, 13, ang, C("#181c22"))
        _rellipse(p, cx, cy, 7, 0, 8, 8, ang, INK)              # đầu từ trên
        _rellipse(p, cx, cy, 7, 0, 7, 7, ang, C("#1c1208"))     # tóc
        _rellipse(p, cx, cy, 5, -2, 3, 3, ang, C("#4a2f16"))
        _rrect(p, cx, cy, 11, -4, 15, 4, ang, SKIN_M)           # mặt lộ phía trước
        _rrect(p, cx, cy, 1, -7, 5, 7, ang, band)               # băng đô
        _rpoly(p, cx, cy, [(1, 4), (-8, 10), (-6, 14), (1, 8)], ang, band)
        sheet.img.alpha_composite(p.img, (f*56, 0))
    v4_save(sheet.img, name, pix=2)

v4_td_sheet("td_player.png", C("#1450c8"), C("#0a2e7a"), C("#2e7ae8"), C("#1450c8"))
v4_td_sheet("td_player2.png", C("#d82e14"), C("#8a1408"), C("#f06828"), C("#d82e14"))

def v4_medal(name, main, dark, lite):
    p = P(28, 40)
    v4_poly(p, [(5, 0), (12, 0), (14, 16), (8, 18)], dark, 2)   # ruy băng
    v4_poly(p, [(16, 0), (23, 0), (20, 18), (14, 16)], main, 2)
    p.r(8, 0, 3, 15, lite); p.r(18, 0, 3, 15, C("#ffffff", 220))
    v4_ell(p, 14, 27, 12, 12, C("#e8b93a"), 3)                  # viền vàng
    v4_ell(p, 14, 27, 9, 9, main, 2)
    v4_poly(p, [(14, 20), (16, 25), (21, 25), (17, 28), (18, 33),
                (14, 30), (10, 33), (11, 28), (7, 25), (12, 25)],
            C("#ffffff"), 1)                                    # ngôi sao
    p.e(10, 22, 3, 2, C("#ffffff", 200))
    v4_save(p.img, name, pix=1)

v4_medal("medal.png", C("#1450c8"), C("#0a2e7a"), C("#2e7ae8"))
v4_medal("medal2.png", C("#d82e14"), C("#8a1408"), C("#f06828"))

# ---------------------------------------------------------------- địch/đạn v4
def v4_drone():
    p = P(64, 48)
    for sgn in (-1, 1):                                         # cánh dơi/máy hai bên
        cx = 32+sgn*14
        v4_poly(p, [(cx, 20), (32+sgn*31, 6), (32+sgn*27, 18),
                    (32+sgn*30, 24), (32+sgn*20, 26), (cx, 28)],
                C("#5e1220"), 2)
        p.line([(cx, 21), (32+sgn*28, 10)], C("#a81e30"), 3)
    p.limb(24, 38, 18, 46, 5, C("#3a0d16")); p.limb(40, 38, 46, 46, 5, C("#3a0d16"))
    v4_ell(p, 32, 25, 19, 18, C("#c81e2e"), 3)                  # cầu mắt đỏ
    v4_ell(p, 32, 25, 15, 14, C("#e83a2e"), 0, C("#e83a2e"))
    p.e(25, 17, 8, 6, C("#ff7a5e"))
    v4_dither(p, 18, 30, 28, 10, C("#8a1220"), 6, 3)
    v4_ell(p, 34, 25, 10, 10, C("#fff2e0"), 3)                  # tròng mắt
    v4_ell(p, 35, 25, 6, 7, C("#7a0e1a"), 0, C("#7a0e1a"))
    v4_ell(p, 36, 25, 3, 4, C("#18060a"), 0, C("#18060a"))
    p.e(33, 21, 2, 2, C("#ffffff"))
    p.line([(24, 14), (42, 18)], C("#18060a"), 4)               # mày giận
    for k in range(3):                                          # răng nanh dưới
        p.poly([(24+k*7, 40), (27+k*7, 46), (30+k*7, 40)], C("#fff2e0"))
    p.line([(32, 8), (32, 2)], C("#3a0d16"), 4); p.e(32, 3, 4, 4, C("#ffb347"))
    v4_save(p.img, "drone.png", pix=2)

v4_drone()

def v4_bullets():
    p = P(20, 8)                                                # đạn đỏ trắng
    p.r(1, 2, 15, 4, C("#c81e2e")); p.r(4, 1, 13, 6, C("#e83a2e"))
    p.r(8, 2, 10, 4, C("#ff8a5e")); p.r(13, 3, 6, 2, C("#ffffff"))
    p.r(0, 3, 4, 2, C("#ffb347", 220)); save(p.img, "bullet.png")
    p = P(20, 8)
    p.r(1, 2, 15, 4, C("#d84a14")); p.r(4, 1, 13, 6, C("#f06828"))
    p.r(8, 2, 10, 4, C("#ffb347")); p.r(13, 3, 6, 2, C("#fff7d6"))
    save(p.img, "bullet_s.png")
    p = P(22, 22)                                               # đạn địch: cầu đỏ
    p.e(11, 11, 10, 10, C("#ff3c2e", 80)); v4_ell(p, 11, 11, 8, 8, C("#c81e2e"), 2)
    p.e(11, 11, 5, 5, C("#ff6e3c")); p.e(9, 8, 3, 3, C("#ffe27a"))
    p.e(8, 7, 1, 1, C("#ffffff")); save(p.img, "ebullet.png")

v4_bullets()


# ---------------------------------------------------------------- tileset 8 màn v4
# 0 mái căn cứ xám/đỏ · 1 trong căn cứ nâu/xám · 2 rừng cọ · 3 hang đá
# nâu + máy xanh · 4 sườn đá cỏ xanh + máy tím · 5 tổ xám/đỏ (top-down)
# · 6 alien tím · 7 lõi alien đỏ sẫm/tím
V4_TILES = [
 dict(body="#6e7278", dark="#3c4046", lite="#a8adb4", top="#c8ccd2", accent="#c81e2e"),
 dict(body="#5e4a2e", dark="#382a18", lite="#8a6e42", top="#9a9284", accent="#c8a24a"),
 dict(body="#3a2a16", dark="#201608", lite="#5e4622", top="#1e9e2e", accent="#7ed492"),
 dict(body="#5e4630", dark="#38281a", lite="#8a6a48", top="#0e8a4a", accent="#2ee88a"),
 dict(body="#5e5648", dark="#38322a", lite="#8a8072", top="#2ea83e", accent="#a81ec8"),
 dict(body="#5e6268", dark="#34383e", lite="#9298a0", top="#c81e2e", accent="#ff5a3c"),
 dict(body="#6e128a", dark="#420a5e", lite="#a81ec8", top="#d82ee8", accent="#7dff9a"),
 dict(body="#4a1226", dark="#2a0a18", lite="#7a1e3e", top="#a81e3e", accent="#ff3c5e"),
]

def v4_tiles():
    for sg, pal in enumerate(V4_TILES):
        body, dark, lite, top, acc = (C(pal[k]) for k in
                                      ("body", "dark", "lite", "top", "accent"))
        r = random.Random(4000+sg)
        # --- ground 160x72 (lát ngang, mặt trên rõ) ---
        p = P(160, 72)
        p.r(0, 0, 160, 72, body)
        if sg in (0, 1):                                        # tấm kim loại + đinh
            for x in range(0, 160, 40):
                p.r(x, 14, 40, 58, shade(body, .92 if (x//40) % 2 else 1.05))
                p.r(x, 14, 3, 58, dark); p.r(x+3, 14, 2, 58, lite)
                for ry in (22, 62):
                    p.e(x+8, ry, 3, 3, dark); p.e(x+32, ry, 3, 3, dark)
                    p.e(x+7, ry-1, 1, 1, lite); p.e(x+31, ry-1, 1, 1, lite)
            p.r(0, 40, 160, 4, dark); p.r(0, 44, 160, 2, lite)
            if sg == 0:
                for x in range(0, 160, 40):                     # giằng X đỏ mờ dưới mái
                    p.line([(x+4, 46), (x+36, 70)], C("#8a1420"), 5)
                    p.line([(x+36, 46), (x+4, 70)], C("#8a1420"), 5)
            else:
                v4_dither(p, 0, 48, 160, 20, shade(body, .7), 8, 3)
        elif sg in (2, 3, 4):                                   # đá/đất phân tầng
            for i, yy in enumerate((20, 38, 56)):
                p.r(0, yy, 160, 5, shade(body, .68)); p.r(0, yy+5, 160, 3, shade(body, 1.18))
            for _ in range(30):
                x, y = r.random()*148, 18+r.random()*46
                p.poly([(x, y+8), (x+7, y), (x+16, y+3), (x+13, y+10)], shade(body, .78))
                p.poly([(x+7, y), (x+16, y+3), (x+9, y+5)], shade(body, 1.25))
            if sg == 3:
                for x in range(8, 160, 32):                     # ống máy xanh trong đá
                    p.r(x, 34, 7, 30, C("#0a3520")); p.r(x, 34, 3, 30, C("#0e5e3a"))
                    p.e(x+3, 40, 2, 2, C("#7ed492"))
            if sg == 4:
                v4_dither(p, 0, 44, 160, 24, C("#5e1e7a"), 10, 3)
        else:                                                   # hữu cơ: sườn + mạch
            for x in range(-10, 170, 26):
                p.e(x, 46, 17, 30, shade(body, .82))
                p.e(x-4, 40, 10, 22, shade(body, 1.12))
                p.line([(x, 20), (x-5, 46), (x, 70)], dark, 4)
            for x in range(12, 160, 32):
                p.line([(x, 18), (x+9, 40), (x+2, 64)], acc, 3)
                p.e(x+7, 34, 4, 5, acc); p.e(x+6, 32, 2, 2, C("#ffffff", 210))
            v4_dither(p, 0, 50, 160, 18, dark, 8, 3)
        # mặt trên
        p.r(0, 0, 160, 15, top); p.r(0, 0, 160, 4, shade(top, 1.4)); p.r(0, 13, 160, 4, dark)
        if sg in (2, 4):                                        # cỏ răng cưa
            for x in range(0, 160, 8):
                hh = 7+((x*7) % 6)
                p.poly([(x, 12), (x+3, 12-hh), (x+7, 12)], C("#0e6e1e") if x % 16 else top)
            v4_dither(p, 0, 4, 160, 8, C("#7ed492"), 7, 2)
        elif sg in (5, 6, 7):                                   # gờ hữu cơ tròn
            for x in range(0, 160, 20):
                p.e(x+10, 8, 12, 8, top); p.e(x+6, 5, 6, 4, shade(top, 1.35))
            for x in range(10, 160, 40): p.e(x, 9, 3, 3, acc)
        elif sg == 3:
            for x in range(0, 160, 20):
                p.r(x+2, 4, 12, 5, C("#0a5e34")); p.e(x+16, 6, 2, 2, C("#2ee88a"))
        else:
            for x in range(6, 160, 20): p.e(x, 8, 2, 2, dark)
            if sg == 0: p.r(0, 10, 160, 3, acc)
        v4_save(p.img, "ground%d.png" % sg, pix=2)
        # --- plat 128x24 ---
        p = P(128, 24)
        if sg in (0, 1, 3):                                     # bục kim loại/grate
            base = C("#0e7a42") if sg == 3 else (C("#8a8f96") if sg == 1 else body)
            v4_rect(p, 0, 0, 128, 13, base, 2)
            p.r(0, 0, 128, 4, shade(base, 1.45))
            for x in range(6, 124, 16): p.r(x, 6, 9, 4, dark)
            for x in range(0, 128, 32):                         # giằng dưới
                p.line([(x+3, 13), (x+16, 23), (x+29, 13)], acc if sg == 0 else dark, 4)
            p.r(0, 11, 128, 3, acc if sg != 1 else C("#e8b93a"))
        elif sg in (2, 4):                                      # phiến đá/log phủ cỏ
            v4_poly(p, [(0, 6), (10, 0), (118, 0), (128, 7), (116, 17), (12, 17)], body, 2)
            p.r(6, 0, 116, 7, top); p.r(6, 0, 116, 3, shade(top, 1.4))
            for x in range(2, 126, 10):
                p.poly([(x, 5), (x+3, -2), (x+7, 5)], C("#0e6e1e"))
            for x in range(14, 120, 26):
                p.line([(x, 10), (x+8, 16)], dark, 3)
            if sg == 2:
                for x in range(8, 124, 18): p.r(x, 9, 4, 7, C("#8a6e2e"))
        else:                                                   # sườn hữu cơ
            p.e(64, 9, 64, 10, body); p.e(64, 5, 64, 7, top)
            for x in range(8, 128, 20):
                p.e(x, 7, 8, 6, shade(top, 1.15)); p.e(x, 6, 3, 3, acc)
                p.line([(x, 14), (x+4, 23)], dark, 4)
            p.line([(0, 13), (128, 13)], INK, 3)
        v4_save(p.img, "plat%d.png" % sg, pix=2)
        # --- block 64x56 ---
        p = P(64, 56)
        if sg in (0, 1, 3, 4):                                  # máy/thùng kim loại
            base = C("#0e7a42") if sg == 3 else (C("#5e2e7a") if sg == 4 else body)
            v4_rect(p, 1, 1, 62, 54, base, 3)
            p.r(1, 1, 62, 10, shade(base, 1.4)); p.r(1, 46, 62, 9, shade(base, .6))
            v4_rect(p, 10, 16, 44, 26, shade(base, .72), 2)
            for k in range(3): p.r(15, 21+k*8, 34, 4, dark)
            p.e(32, 29, 7, 7, acc); p.e(32, 29, 4, 4, C("#ffe27a")); p.e(30, 27, 2, 2, C("#ffffff"))
            for rx, ry in [(7, 7), (57, 7), (7, 49), (57, 49)]:
                p.e(rx, ry, 3, 3, dark); p.e(rx-1, ry-1, 1, 1, lite)
            if sg == 0:
                p.line([(4, 52), (60, 14)], C("#8a1420", 170), 5)
                p.line([(60, 52), (4, 14)], C("#8a1420", 170), 5)
        elif sg == 2:                                           # thùng gỗ dây leo
            v4_rect(p, 1, 1, 62, 54, C("#7a5638"), 3)
            for k in range(4):
                p.r(1, 1+k*14, 62, 12, C("#8a6544" if k % 2 else "#6e4a2c"))
                p.r(1, 1+k*14, 62, 3, C("#a67c52"))
            p.line([(5, 5), (59, 51)], C("#3a2812"), 7); p.line([(59, 5), (5, 51)], C("#3a2812"), 7)
            for k in range(6):
                p.e(8+k*10, 4+((k*13) % 10), 6, 4, C("#1e9e2e"))
            p.e(32, 28, 6, 6, C("#c81e2e")); p.e(32, 28, 3, 3, C("#ffd94d"))
        else:                                                   # túi trứng/mắt hữu cơ
            v4_ell(p, 32, 28, 31, 27, body, 3)
            v4_ell(p, 24, 20, 17, 15, shade(body, 1.2), 0, shade(body, 1.2))
            for k in range(5):
                p.poly([(8+k*12, 10), (14+k*12, 0), (20+k*12, 10)], dark)
            p.line([(4, 34), (24, 26), (44, 36), (60, 28)], acc, 4)
            v4_ell(p, 32, 30, 13, 15, C("#fff2e0") if sg == 6 else acc, 3)
            v4_ell(p, 32, 30, 7, 9, C("#18060a") if sg == 6 else C("#ffe27a"), 0,
                   C("#18060a") if sg == 6 else C("#ffe27a"))
            p.e(28, 24, 3, 3, C("#ffffff"))
        v4_save(p.img, "block%d.png" % sg, pix=2)

v4_tiles()

# ---------------------------------------------------------------- top-down sàn/tường v4
def v4_td_base_floor(seed):
    """Sàn trong căn cứ: tấm nâu/xám, đinh, khe gió (128x128 lát lặp)."""
    r = random.Random(seed); p = P(128, 128)
    p.r(0, 0, 128, 128, C("#3a2c18"))
    for gy in range(2):
        for gx in range(2):
            x, y = gx*64, gy*64
            base = C("#6e562e") if (gx+gy) % 2 else C("#5e4a2a")
            p.r(x+2, y+2, 60, 60, base)
            p.r(x+2, y+2, 60, 6, C("#8a6e42")); p.r(x+2, y+56, 60, 6, C("#42321c"))
            p.r(x+2, y+2, 6, 60, C("#7a6238")); p.r(x+56, y+2, 6, 60, C("#4a3a20"))
            p.r(x+13, y+13, 38, 38, shade(base, .88))
            p.r(x+13, y+13, 38, 4, shade(base, 1.2))
            for rx, ry in [(8, 8), (56, 8), (8, 56), (56, 56)]:
                p.e(x+rx, y+ry, 3, 3, C("#2a1e0e")); p.e(x+rx-1, y+ry-1, 1, 1, C("#c8b088"))
            if (gx+gy) % 2:
                for k in range(3): p.r(x+20, y+24+k*9, 24, 4, C("#2e2212"))
            else:
                p.d.ellipse([x+20, y+20, x+44, y+44], outline=C("#42321c"), width=4)
                p.e(x+32, y+32, 4, 4, C("#8a6e42"))
    p.r(0, 0, 128, 3, C("#241a0c")); p.r(0, 64, 128, 3, C("#241a0c"))
    p.r(0, 0, 3, 128, C("#241a0c")); p.r(64, 0, 3, 128, C("#241a0c"))
    v4_dither(p, 6, 6, 116, 116, C("#4a3a20"), 11, 2)
    return p.img

def v4_td_nest_floor(seed):
    """Sàn tổ: xám hữu cơ, mạch đỏ nối qua mép để lát lặp (128x128)."""
    r = random.Random(seed); p = P(128, 128)
    p.r(0, 0, 128, 128, C("#3c4046"))
    for cx, cy, rr in [(32, 32, 31), (96, 32, 31), (32, 96, 31), (96, 96, 31), (64, 64, 27)]:
        p.e(cx, cy, rr, rr*.84, C("#4c5058")); p.e(cx-8, cy-8, rr*.58, rr*.44, C("#5e626a"))
        p.d.ellipse([cx-rr, cy-rr*.84, cx+rr, cy+rr*.84], outline=C("#26292e"), width=4)
    for yy in (32, 96):
        p.line([(0, yy), (32, yy-9), (64, yy+6), (96, yy-7), (128, yy)], C("#6e1018"), 5)
        p.line([(0, yy), (32, yy-9), (64, yy+6), (96, yy-7), (128, yy)], C("#b82a24"), 2)
    for xx in (32, 96):
        p.line([(xx, 0), (xx-8, 32), (xx+7, 64), (xx-6, 96), (xx, 128)], C("#8a1420"), 6)
        p.line([(xx, 0), (xx-8, 32), (xx+7, 64), (xx-6, 96), (xx, 128)], C("#c81e2e"), 2)
    for px, py in [(32, 32), (96, 32), (32, 96), (96, 96), (64, 64)]:
        v4_ell(p, px, py, 8, 10, C("#8a1420"), 2)
        p.e(px, py, 5, 7, C("#c82a24")); p.e(px-2, py-4, 2, 3, C("#ffb0a0"))
    v4_dither(p, 6, 6, 116, 116, C("#2e3238"), 9, 3)
    return p.img

def v4_td_base_wall():
    p = P(64, 64)
    p.r(0, 0, 64, 64, C("#2a2114"))
    v4_rect(p, 2, 2, 60, 60, C("#6e7278"), 3)
    p.r(2, 2, 60, 11, C("#a8adb4")); p.r(2, 51, 60, 11, C("#3c4046"))
    p.r(2, 2, 9, 60, C("#8a8f96")); p.r(53, 2, 9, 60, C("#4c5058"))
    v4_rect(p, 14, 16, 36, 32, C("#565a60"), 2)
    for k in range(3): p.r(19, 22+k*9, 26, 4, C("#26292e"))
    p.r(14, 16, 36, 4, C("#c8ccd2"))
    for rx, ry in [(8, 8), (56, 8), (8, 56), (56, 56)]:
        p.e(rx, ry, 3, 3, C("#26292e")); p.e(rx-1, ry-1, 1, 1, C("#e8ecf0"))
    for k in range(4):
        p.poly([(4+k*16, 62), (12+k*16, 62), (8+k*16, 55), (0+k*16, 55)],
               C("#e8b93a" if k % 2 else "#181818"))
    return p.img

def v4_td_nest_wall(seed):
    r = random.Random(seed); p = P(64, 64)
    p.r(0, 0, 64, 64, C("#26292e"))
    v4_ell(p, 32, 32, 31, 31, C("#565a60"), 3)
    v4_ell(p, 24, 23, 19, 17, C("#6e7278"), 0, C("#6e7278"))
    v4_ell(p, 43, 43, 16, 14, C("#3c4046"), 0, C("#3c4046"))
    for k in range(4):                                          # sườn xám
        p.d.arc([6+k*4, 6+k*4, 58-k*4, 58-k*4], 200, 340, fill=C("#8a8f96"), width=3)
    p.line([(0, 20), (22, 30), (42, 21), (64, 31)], C("#c81e2e"), 5)
    p.line([(14, 64), (26, 42), (20, 16), (30, 0)], C("#a81e2e"), 4)
    for px, py in [(20, 43), (46, 23), (39, 49)]:
        v4_ell(p, px, py, 8, 10, C("#a81e2e"), 2)
        p.e(px, py, 5, 7, C("#e83a2e")); p.e(px-2, py-3, 2, 2, C("#ffb0a0"))
    for k in range(5):
        p.poly([(4+k*13, 9), (10+k*13, 0), (16+k*13, 9)], C("#8a8f96"))
    v4_dither(p, 6, 6, 52, 52, C("#34383e"), 8, 3)
    return p.img

v4_save(v4_td_base_floor(11), "td_floor1.png", pix=2)
v4_save(v4_td_base_wall(), "td_wall1.png", pix=2)
# tổ xám/đỏ: giữ tên cũ td_floor4/td_wall4 + biến thể theo chỉ số màn 5
v4_save(v4_td_nest_floor(44), "td_floor4.png", pix=2)
v4_save(v4_td_nest_wall(44), "td_wall4.png", pix=2)
v4_save(v4_td_nest_floor(55), "td_floor5.png", pix=2)
v4_save(v4_td_nest_wall(55), "td_wall5.png", pix=2)

# ---------------------------------------------------------------- background 8 màn v4
def v4_cloud(p, x, y, w, main, dark):
    """Dải mây phẳng kiểu 8-bit: thân gợn sóng + viền tối dưới."""
    pts = []
    for i in range(9):
        pts.append((x+w*i/8, y-8-((i*37) % 13)))
    for i in range(8, -1, -1):
        pts.append((x+w*i/8, y+9+((i*23) % 7)))
    p.poly(pts, dark)
    pts2 = [(px, py-5) for px, py in pts]
    p.poly(pts2, main)
    p.r(x+w*.18, y-13, w*.3, 5, shade(main, 1.35))

def v4_girder(p, x, y, w, h, col="#c81e2e", dark="#7a0e1a"):
    p.r(x, y, 12, h, C(dark)); p.r(x+w-12, y, 12, h, C(dark))
    p.r(x, y, w, 10, C(dark)); p.r(x, y+h-10, w, 10, C(dark))
    p.line([(x+8, y+8), (x+w-8, y+h-8)], C(col), 13)
    p.line([(x+w-8, y+8), (x+8, y+h-8)], C(col), 13)
    p.line([(x+8, y+8), (x+w-8, y+h-8)], C("#ff6e5e"), 4)
    p.e(x+w/2, y+h/2, 9, 9, C(dark)); p.e(x+w/2, y+h/2, 4, 4, C("#ffb0a0"))

def v4_metal_block(p, x, y, w, h, base="#6e7278", dark="#3c4046", lite="#a8adb4"):
    p.r(x, y, w, h, C(base)); p.r(x, y, w, 12, C(lite)); p.r(x, y+h-14, w, 14, C(dark))
    p.r(x, y, 10, h, C(lite)); p.r(x+w-10, y, 10, h, C(dark))
    for px in range(int(x)+22, int(x+w)-16, 44):
        p.r(px, y+16, 3, h-32, C(dark))
    for px in range(int(x)+16, int(x+w)-12, 44):
        for py in range(int(y)+26, int(y+h)-26, 40):
            p.r(px, py, 16, 11, C("#26292e")); p.r(px, py, 16, 3, C(lite))
    for px in range(int(x)+14, int(x+w)-8, 36):
        p.e(px, y+7, 3, 3, C(dark))

def v4_palm(p, x, top, bot, trunk="#a87a28", tones=("#0e6e1e", "#14962e", "#1ec83e", "#5ee86e")):
    p.poly([(x-11, bot), (x-6, top), (x+7, top), (x+13, bot)], C(trunk))
    p.poly([(x+2, bot), (x+5, top), (x+13, bot)], shade(C(trunk), .68))
    for yy in range(int(top)+16, int(bot)-8, 26):
        p.line([(x-8, yy), (x+10, yy-7)], C("#5e4212"), 4)
    for k in range(9):                                          # lá cọ toả tròn
        a = math.radians(180+k*22)
        ex, ey = x+math.cos(a)*118, top+math.sin(a)*62-16
        mx, my = x+math.cos(a)*62, top+math.sin(a)*44-30
        p.line([(x, top), (mx, my), (ex, ey+26)], C(tones[k % 3]), 15)
        p.line([(x, top-4), (mx, my-5), (ex, ey+18)], C(tones[3] if k % 3 == 0 else tones[2]), 5)
        for t in (.45, .7, .92):
            lx = x+(ex-x)*t; ly = top+(ey+26-top)*t-14*t
            p.line([(lx, ly), (lx-13, ly+22)], C(tones[1]), 5)
            p.line([(lx, ly), (lx+13, ly+22)], C(tones[0]), 5)
    leaf_cluster(p, x, top-18, 66, list(tones), 34)
    p.e(x-9, top+12, 8, 8, C("#6e4a16")); p.e(x+10, top+14, 8, 8, C("#8a5e1e"))

def v4_canopy(p, x, y, w, tones=("#0a5216", "#0e6e1e", "#14962e", "#1ec83e", "#5ee86e")):
    r = random.Random(int(x*3+y))
    for _ in range(46):
        cx, cy = x+r.random()*w, y+r.random()*54
        p.e(cx, cy, 30+r.random()*30, 17+r.random()*15, C(r.choice(tones[:4])))
    for _ in range(60):
        cx, cy = x+r.random()*w, y-6+r.random()*52
        p.r(cx, cy, 9, 6, C(r.choice(tones[2:])))

def v4_rock(p, pts, base="#5e5648", dark="#38322a", lite="#8a8072"):
    p.poly(pts, C(base))
    xs = [q[0] for q in pts]; ys = [q[1] for q in pts]
    for yy in range(int(min(ys))+26, int(max(ys))-8, 34):
        p.line([(min(xs)+8, yy), ((min(xs)+max(xs))/2, yy-9), (max(xs)-8, yy+4)], C(dark), 5)
    v4_dither(p, min(xs)+12, min(ys)+20, max(xs)-min(xs)-24, max(ys)-min(ys)-30, C(lite), 15, 4)

def v4_ribs(p, x, y, w, h, main, dark, lite, flip=False):
    """Sườn hữu cơ cong lặp ngang."""
    for px in range(int(x)-40, int(x+w)+40, 112):
        pts = []
        for i in range(13):
            t = i/12
            pts.append((px+math.sin(t*3.14)*(34 if not flip else -34), y+h*t))
        p.line(pts, C(dark), 25); p.line(pts, C(main), 17)
        p.line([(qx-4, qy) for qx, qy in pts], C(lite), 5)

def v4_backgrounds():
    for sg in range(8):
        # ---------------- lớp xa (đặc) ----------------
        p = P(960, 540)
        if sg == 0:
            p.r(0, 0, 960, 540, C("#050508"))
            def far(off):
                v4_cloud(p, off+30, 74, 300, C("#a81e5e"), C("#5e0e3a"))
                v4_cloud(p, off+520, 46, 360, C("#e85e1e"), C("#8a2a0e"))
                v4_cloud(p, off+300, 132, 250, C("#7a1e8a"), C("#420a5e"))
                v4_cloud(p, off+760, 150, 280, C("#c83a5e"), C("#6e1430"))
                v4_metal_block(p, off+40, 268, 300, 272)
                v4_metal_block(p, off+430, 196, 380, 344)
                v4_girder(p, off+470, 322, 130, 150); v4_girder(p, off+640, 322, 130, 150)
                v4_metal_block(p, off+850, 300, 240, 240)
                p.line([(off+590, 196), (off+590, 108)], C("#8a8f96"), 5)
                p.e(off+590, 102, 6, 6, C("#ff3c2e"))
                p.r(off, 500, 960, 40, C("#26292e"))
            wrapped(far)
        elif sg == 1:
            p.r(0, 0, 960, 540, C("#2a2012"))
            for gy in range(4):
                for gx in range(6):
                    x, y = gx*160, gy*135
                    base = C("#5e4a2a") if (gx+gy) % 2 else C("#52401f")
                    p.r(x+3, y+3, 154, 129, base)
                    p.r(x+3, y+3, 154, 9, C("#7a6238")); p.r(x+3, y+120, 154, 12, C("#382a14"))
                    for rx, ry in [(16, 16), (144, 16), (16, 116), (144, 116)]:
                        p.e(x+rx, y+ry, 4, 4, C("#241a0c")); p.e(x+rx-1, y+ry-1, 2, 2, C("#c8b088"))
                    if (gx+gy) % 3 == 0:
                        for k in range(4): p.r(x+42, y+42+k*15, 76, 7, C("#2e2212"))
            p.r(0, 0, 960, 26, C("#3c4046")); p.r(0, 26, 960, 6, C("#8a8f96"))
            for x in range(40, 960, 160):
                p.e(x, 58, 26, 16, C("#ffd97a", 55)); p.e(x, 52, 8, 8, C("#ffd97a"))
                p.r(x-3, 26, 6, 20, C("#26292e"))
        elif sg == 2:
            p.r(0, 0, 960, 540, C("#020604"))
            def far(off):
                for x in range(-30, 1000, 92):
                    p.r(off+x, 120, 17, 420, C("#6e5216"))
                    p.r(off+x, 120, 6, 420, C("#8a6a22"))
                    for yy in range(150, 520, 44):
                        p.line([(off+x, yy), (off+x+16, yy-10)], C("#42300c"), 4)
                v4_canopy(p, off-40, 26, 1040)
                v4_canopy(p, off-20, 92, 1000,
                          ("#083a10", "#0a5216", "#0e6e1e", "#14962e", "#1ec83e"))
                p.r(off, 486, 960, 54, C("#0a5216"))
                for x in range(0, 960, 12):
                    p.poly([(off+x, 492), (off+x+4, 472-((x*7) % 14)), (off+x+9, 492)],
                           C("#14962e" if x % 24 else "#1ec83e"))
            wrapped(far)
        elif sg == 3:
            p.r(0, 0, 960, 540, C("#0d0906"))
            def far(off):
                v4_rock(p, [(off-40, 540), (off-20, 150), (off+180, 70), (off+420, 130),
                            (off+640, 60), (off+880, 140), (off+1000, 540)],
                        "#4a3826", "#2a1e12", "#6e543a")
                for x in range(30, 960, 118):                   # nhũ đá
                    hh = 70+((x*13) % 80)
                    p.poly([(off+x, 0), (off+x+22, hh), (off+x+46, 0)], C("#5e4630"))
                    p.poly([(off+x+22, hh), (off+x+46, 0), (off+x+30, 0)], C("#38281a"))
                for x in (150, 470, 790):                       # khung máy xanh xa
                    p.r(off+x, 190, 20, 350, C("#0a5e34")); p.r(off+x, 190, 7, 350, C("#2ee88a"))
                    p.r(off+x-16, 180, 52, 22, C("#0e7a42"))
                    for yy in range(240, 500, 64): p.e(off+x+10, yy, 4, 4, C("#c9ffd9"))
                p.line([(off, 300), (off+960, 300)], C("#0a5e34"), 12)
                p.line([(off, 296), (off+960, 296)], C("#2ee88a"), 4)
            wrapped(far)
        elif sg == 4:
            p.r(0, 0, 960, 540, C("#070510"))
            def far(off):
                v4_cloud(p, off+60, 66, 340, C("#7a1e9e"), C("#420a5e"))
                v4_cloud(p, off+560, 110, 360, C("#c83a7a"), C("#6e1440"))
                v4_cloud(p, off+330, 168, 260, C("#e87a2e"), C("#8a4212"))
                v4_rock(p, [(off-60, 540), (off+90, 280), (off+300, 210), (off+470, 540)])
                v4_rock(p, [(off+430, 540), (off+620, 240), (off+820, 300), (off+1020, 540)],
                        "#524a3e", "#322c24", "#7a7264")
                for x, y, w in [(205, 218, 190), (545, 248, 180)]:  # cỏ trên đỉnh đá
                    p.poly([(off+x, y+16), (off+x+30, y-8), (off+x+w-30, y-4),
                            (off+x+w, y+18), (off+x+w-40, y+24), (off+x+36, y+22)], C("#1e9e2e"))
                    for gx in range(0, w, 16):
                        p.poly([(off+x+gx, y+6), (off+x+gx+5, y-12), (off+x+gx+11, y+6)],
                               C("#2ee83e"))
                for x in (360, 860):                            # tháp máy tím xa
                    p.r(off+x, 300, 62, 240, C("#420a5e")); p.r(off+x, 300, 62, 16, C("#a81ec8"))
                    p.e(off+x+31, 360, 15, 15, C("#d82ee8")); p.e(off+x+31, 360, 7, 7, C("#ffe27a"))
                    for yy in range(410, 520, 34): p.r(off+x+10, yy, 42, 8, C("#2a0640"))
            wrapped(far)
        elif sg == 5:
            p.r(0, 0, 960, 540, C("#1c1f24"))
            def far(off):
                for x in range(-60, 1020, 150):
                    p.e(off+x, 280, 92, 280, C("#34383e"))
                    p.e(off+x-18, 250, 62, 230, C("#454a52"))
                v4_ribs(p, off, -20, 960, 580, "#454a52", "#1c1f24", "#6e7278")
                for x in range(70, 960, 190):
                    p.line([(off+x, 60), (off+x+44, 220), (off+x+8, 400), (off+x+52, 540)],
                           C("#a81e2e"), 8)
                    p.line([(off+x, 60), (off+x+44, 220), (off+x+8, 400), (off+x+52, 540)],
                           C("#e83a2e"), 3)
                    v4_ell(p, off+x+30, 300, 16, 22, C("#6e1018"), 3)
                    p.e(off+x+30, 300, 9, 14, C("#a81e2e")); p.e(off+x+25, 291, 3, 5, C("#ff8a7a"))
            wrapped(far)
        elif sg == 6:
            p.r(0, 0, 960, 540, C("#050208"))
            def far(off):
                v4_canopy(p, off+430, 392, 560,
                          ("#041c08", "#06280e", "#083a10", "#0a5216", "#0e6e1e"))
                p.r(off, 0, 960, 92, C("#6e128a")); p.r(off, 452, 960, 88, C("#6e128a"))
                for x in range(-20, 1000, 74):
                    p.e(off+x, 88, 44, 34, C("#8a1eb0")); p.e(off+x, 456, 44, 34, C("#8a1eb0"))
                    p.e(off+x-10, 76, 20, 15, C("#c82ee8")); p.e(off+x-10, 444, 20, 15, C("#c82ee8"))
                for x in range(60, 960, 190):                   # mắt oval trong thịt tím
                    for yy in (48, 496):
                        v4_ell(p, off+x, yy, 34, 22, C("#420a5e"), 3)
                        v4_ell(p, off+x, yy, 20, 13, C("#d82ee8"), 0, C("#d82ee8"))
                        p.e(off+x, yy, 7, 9, C("#18060a")); p.e(off+x-8, yy-6, 4, 3, C("#ffffff"))
                v4_dither(p, off, 8, 960, 76, C("#420a5e"), 13, 4)
                v4_dither(p, off, 462, 960, 70, C("#420a5e"), 13, 4)
            wrapped(far)
        else:
            p.r(0, 0, 960, 540, C("#0d0410"))
            def far(off):
                p.e(off+480, 280, 330, 250, C("#2a0a26"))
                p.e(off+480, 280, 250, 190, C("#420f36"))
                v4_ribs(p, off+60, -30, 840, 600, "#47102c", "#20081a", "#7a1e3e")
                for x, y, rr in [(190, 170, 42), (770, 150, 50), (250, 400, 36), (720, 410, 44)]:
                    v4_ell(p, off+x, y, rr, rr*1.2, C("#4a0c1e"), 3)
                    p.e(off+x, y, rr*.62, rr*.78, C("#7a1630"))
                    p.e(off+x-rr*.25, y-rr*.35, rr*.18, rr*.24, C("#c86a7a"))
                p.line([(off+120, 540), (off+330, 330), (off+470, 280)], C("#a81e3e"), 9)
                p.line([(off+840, 540), (off+640, 330), (off+500, 280)], C("#a81e3e"), 9)
            wrapped(far)
        img = v4_pix(p.img.convert("RGB"), 3)
        path = os.path.join(OUT, "bg%d_far.jpg" % sg)
        img.save(path, quality=92)
        print("bg%d_far.jpg" % sg, img.size, os.path.getsize(path)//1024, "KB")
        # ---------------- lớp giữa (trong suốt) ----------------
        p = P(960, 540)
        if sg == 0:
            def mid(off):
                v4_metal_block(p, off-70, 330, 300, 210, "#7a7f86", "#454a52", "#c8ccd2")
                v4_girder(p, off+300, 386, 150, 154)
                v4_metal_block(p, off+560, 356, 260, 184, "#7a7f86", "#454a52", "#c8ccd2")
                for x in (off+60, off+660):                    # lan can đỏ trên mái
                    for px in range(int(x), int(x)+150, 25):
                        p.r(px, 306, 5, 28, C("#c81e2e"))
                    p.r(x, 302, 150, 6, C("#e83a2e")); p.r(x, 318, 150, 4, C("#8a1420"))
                p.r(off+880, 420, 70, 120, C("#565a60")); p.r(off+880, 420, 70, 12, C("#a8adb4"))
                for yy in range(448, 520, 22): p.r(off+892, yy, 46, 8, C("#26292e"))
            wrapped(mid)
        elif sg == 1:
            def mid(off):
                for x in (off+30, off+470, off+880):           # cột thép gần
                    p.r(x, 60, 74, 480, C("#3c4046")); p.r(x, 60, 16, 480, C("#6e7278"))
                    p.r(x+58, 60, 16, 480, C("#26292e"))
                    for yy in range(110, 520, 72):
                        p.r(x+8, yy, 58, 12, C("#565a60")); p.e(x+37, yy+6, 4, 4, C("#e8b93a"))
                p.r(off, 96, 960, 20, C("#454a52")); p.r(off, 96, 960, 6, C("#8a8f96"))
                for x in range(150, 960, 300):                 # ống + van đỏ
                    p.line([(off+x, 116), (off+x, 210)], C("#6e7278"), 14)
                    p.d.ellipse([off+x-20, 196, off+x+20, 236], outline=C("#c81e2e"), width=7)
                    p.line([(off+x-20, 216), (off+x+20, 216)], C("#c81e2e"), 5)
                for x in (off+210, off+640):                   # thùng hàng
                    v4_rect(p, x, 440, 110, 100, C("#6e4a2c"), 3)
                    p.line([(x+6, 446), (x+104, 534)], C("#3a2812"), 9)
                    p.line([(x+104, 446), (x+6, 534)], C("#3a2812"), 9)
            wrapped(mid)
        elif sg == 2:
            def mid(off):
                for x, top in [(90, 150), (400, 118), (700, 158), (940, 128)]:
                    v4_palm(p, off+x, top, 545)
                for x in (230, 560, 840):
                    v4_canopy(p, off+x-90, 452, 190)
                for x in range(0, 960, 16):
                    p.poly([(off+x, 540), (off+x+5, 500-((x*11) % 22)), (off+x+12, 540)],
                           C("#0e6e1e" if x % 32 else "#1ec83e"))
            wrapped(mid)
        elif sg == 3:
            def mid(off):
                v4_rock(p, [(off-60, 540), (off-30, 300), (off+70, 240), (off+150, 540)],
                        "#5e4630", "#38281a", "#8a6a48")
                v4_rock(p, [(off+790, 540), (off+860, 270), (off+950, 320), (off+1020, 540)],
                        "#5e4630", "#38281a", "#8a6a48")
                for x in (250, 560):                           # giàn máy xanh
                    p.r(off+x, 150, 26, 390, C("#0a5e34")); p.r(off+x, 150, 9, 390, C("#2ee88a"))
                    p.r(off+x+170, 150, 26, 390, C("#0a5e34")); p.r(off+x+170, 150, 9, 390, C("#2ee88a"))
                    p.r(off+x-14, 132, 224, 30, C("#0e7a42")); p.r(off+x-14, 132, 224, 9, C("#2ee88a"))
                    p.line([(off+x+26, 220), (off+x+170, 330)], C("#0e7a42"), 12)
                    p.line([(off+x+170, 220), (off+x+26, 330)], C("#0a5e34"), 12)
                    v4_ell(p, off+x+98, 275, 24, 24, C("#0a3a22"), 3)
                    p.e(off+x+98, 275, 13, 13, C("#2ee88a")); p.e(off+x+93, 269, 4, 4, C("#eaffea"))
                for x in range(120, 960, 210):
                    p.poly([(off+x, 540), (off+x+18, 452), (off+x+38, 540)], C("#6e543a"))
            wrapped(mid)
        elif sg == 4:
            def mid(off):
                v4_rock(p, [(off-70, 540), (off+40, 380), (off+210, 350), (off+300, 540)])
                v4_rock(p, [(off+640, 540), (off+760, 370), (off+920, 400), (off+1030, 540)])
                for x, y, w in [(55, 356, 160), (725, 376, 175)]:
                    p.poly([(off+x, y+18), (off+x+36, y-6), (off+x+w-36, y-2),
                            (off+x+w, y+20), (off+x+w-44, y+26), (off+x+40, y+24)], C("#1e9e2e"))
                    for gx in range(0, w, 18):
                        p.poly([(off+x+gx, y+8), (off+x+gx+5, y-13), (off+x+gx+12, y+8)],
                               C("#2ee83e"))
                # máy tím giữa cảnh: thân, ống, bánh răng
                p.r(off+400, 330, 170, 210, C("#5e1e7a")); p.r(off+400, 330, 170, 20, C("#a81ec8"))
                p.r(off+416, 372, 138, 90, C("#420a5e"))
                v4_ell(p, off+485, 417, 34, 34, C("#2a0640"), 3)
                p.e(off+485, 417, 20, 20, C("#d82ee8")); p.e(off+485, 417, 9, 9, C("#ffe27a"))
                for k in range(8):
                    a = k*6.2832/8
                    p.r(off+485+math.cos(a)*42-7, 417+math.sin(a)*42-7, 14, 14, C("#7a2ea0"))
                p.r(off+418, 252, 30, 82, C("#5e1e7a")); p.r(off+418, 252, 10, 82, C("#a81ec8"))
                p.r(off+410, 238, 46, 18, C("#420a5e"))
                for k in range(3): p.e(off+433+k*10, 224-k*14, 11+k*4, 8+k*3, C("#c8a8d8", 130))
                for yy in range(486, 532, 18): p.r(off+420, yy, 130, 7, C("#2a0640"))
            wrapped(mid)
        elif sg == 5:
            def mid(off):
                for x in (60, 900):
                    v4_ribs(p, off+x-70, 40, 150, 540, "#565a60", "#26292e", "#8a8f96")
                for x in (210, 540, 800):
                    v4_ell(p, off+x, 452, 40, 52, C("#8a1420"), 4)
                    p.e(off+x, 452, 27, 39, C("#c81e2e")); p.e(off+x-11, 430, 10, 16, C("#ff8a7a"))
                for x in range(40, 960, 160):
                    p.poly([(off+x, 540), (off+x+16, 462), (off+x+34, 540)], C("#454a52"))
            wrapped(mid)
        elif sg == 6:
            def mid(off):
                p.r(off, 0, 960, 54, C("#8a1eb0")); p.r(off, 492, 960, 48, C("#8a1eb0"))
                for x in range(-30, 1010, 92):
                    p.e(off+x, 54, 52, 36, C("#a81ec8")); p.e(off+x, 492, 52, 36, C("#a81ec8"))
                    p.e(off+x-14, 40, 22, 15, C("#e85eff")); p.e(off+x-14, 478, 22, 15, C("#e85eff"))
                    p.line([(off+x+18, 66), (off+x+26, 112)], C("#6e128a"), 15)
                    p.e(off+x+27, 118, 10, 12, C("#d82ee8"))
                for x in (180, 520, 850):
                    v4_ell(p, off+x, 500, 44, 30, C("#420a5e"), 3)
                    v4_ell(p, off+x, 500, 27, 18, C("#e85eff"), 0, C("#e85eff"))
                    p.e(off+x, 500, 10, 12, C("#18060a"))
            wrapped(mid)
        else:
            def mid(off):
                for x in (50, 910):
                    v4_ribs(p, off+x-80, 30, 170, 550, "#5e1436", "#2a0a1e", "#a81e4a")
                for x, y in [(210, 462), (750, 462)]:
                    v4_ell(p, off+x, y, 46, 58, C("#5e0e26"), 4)
                    p.e(off+x, y, 32, 44, C("#a81e3e")); p.e(off+x-12, y-21, 11, 16, C("#ff8a9a"))
                for x in range(60, 960, 180):
                    p.poly([(off+x, 540), (off+x+20, 448), (off+x+42, 540)], C("#420f2a"))
                    p.e(off+x+21, 486, 5, 7, C("#ff3c5e"))
            wrapped(mid)
        v4_save(p.img, "bg%d_mid.png" % sg, pix=3)

v4_backgrounds()

# ---------------------------------------------------------------- boss 8 màn v4
def v4_cannon(p, x, y, length=74, h=20, down=False):
    """Pháo nòng hướng trái (hoặc xuống nếu down=True), gốc tại tháp."""
    if down:
        v4_rect(p, x-h//2, y, h, length, C("#22262e"), 2)
        p.r(x-h//2, y, 6, length, C("#5d6672"))
        v4_rect(p, x-h//2-4, y+length-16, h+8, 16, C("#121418"), 2)
        for k in range(3): p.r(x-4, y+14+k*16, 8, 5, C("#0a0c10"))
    else:
        v4_rect(p, x-length, y-h//2, length, h, C("#22262e"), 2)
        p.r(x-length, y-h//2, length, 6, C("#5d6672"))
        v4_rect(p, x-length, y-h//2-4, 16, h+8, C("#121418"), 2)
        for k in range(3): p.r(x-length+22+k*16, y-4, 6, 8, C("#0a0c10"))

def v4_turret(p, cx, cy, r, base="#565a60", lite="#a8adb4", dark="#34383e"):
    v4_ell(p, cx, cy, r, r*.88, C(base), 3)
    v4_ell(p, cx-r*.3, cy-r*.34, r*.52, r*.36, C(lite), 0, C(lite))
    v4_ell(p, cx, cy, r*.55, r*.48, C(dark), 2)
    p.e(cx, cy, r*.2, r*.2, C("#ff3c2e")); p.e(cx-r*.07, cy-r*.07, r*.07, r*.07, C("#ffffff"))

def v4_socket(p, cx, cy, r, ring="#26292e"):
    v4_ell(p, cx, cy, r+9, r+9, C(ring), 3)
    for k in range(8):
        a = k*6.2832/8
        p.e(cx+math.cos(a)*(r+4), cy+math.sin(a)*(r+4), 3, 3, C("#a8adb4"))
    _glow_core(p, cx, cy, r)

def v4_tentacle(p, pts, w, main, dark, lite):
    p.line(pts, C(dark), w+7); p.line(pts, C(main), w)
    p.line([(x-w*.22, y-w*.22) for x, y in pts], C(lite), max(3, w//3))
    ex, ey = pts[-1]; p.e(ex, ey, w*.55, w*.55, C(main))

def v4_bosses():
    out = {}
    # ---- S1 trực thăng gunship 340x240, mũi trái, lõi (128,138) ----
    p = P(340, 240)
    p.line([(16, 36), (324, 20)], C("#181c22"), 8)
    p.line([(34, 54), (306, 66)], C("#454a52", 200), 5)
    p.poly([(16, 36), (58, 30), (58, 42)], C("#565a60"))
    p.poly([(324, 20), (282, 18), (282, 30)], C("#565a60"))
    p.r(158, 34, 14, 36, C("#26292e")); v4_ell(p, 165, 40, 13, 10, C("#565a60"), 2)
    p.poly([(178, 104), (306, 84), (324, 96), (308, 112), (186, 130)], C("#454a52"))  # đuôi
    p.poly([(178, 104), (306, 84), (308, 96), (186, 116)], C("#6e7278"))
    p.r(238, 94, 42, 11, C("#c81e2e")); p.r(238, 94, 42, 4, C("#ff7a6e"))
    p.poly([(296, 90), (314, 42), (330, 46), (320, 108), (302, 112)], C("#565a60"))
    p.poly([(302, 110), (330, 134), (318, 146), (298, 122)], C("#454a52"))
    p.line([(314, 60), (314, 100)], C("#181c22"), 6)
    p.line([(298, 80), (330, 80)], C("#454a52"), 5)
    v4_ell(p, 314, 80, 7, 7, C("#26292e"), 2); p.e(314, 80, 3, 3, C("#ff3c2e"))
    # thân
    v4_poly(p, [(36, 132), (56, 88), (108, 66), (178, 68), (204, 94),
                (198, 148), (156, 172), (78, 172), (44, 156)], C("#565a60"), 3)
    v4_poly(p, [(56, 88), (108, 66), (178, 68), (188, 88), (82, 98), (48, 118)],
            C("#7a7f86"), 0, C("#7a7f86"))
    v4_poly(p, [(44, 156), (78, 172), (156, 172), (166, 154), (64, 148)],
            C("#34383e"), 0, C("#34383e"))
    v4_rect(p, 124, 58, 70, 26, C("#454a52"), 2)
    for k in range(4): p.r(134+k*16, 68, 10, 10, C("#181c22"))
    p.r(124, 58, 70, 6, C("#a8adb4"))
    v4_poly(p, [(52, 128), (64, 92), (104, 78), (118, 90), (112, 130), (74, 140)],
            C("#12303e"), 3)                                    # buồng lái
    v4_poly(p, [(62, 118), (72, 94), (98, 86), (104, 98), (86, 118)], C("#2e9ec8"), 0, C("#2e9ec8"))
    v4_poly(p, [(68, 112), (76, 96), (88, 92), (78, 112)], C("#bfeaff"), 0, C("#bfeaff"))
    p.line([(112, 90), (112, 130)], C("#181c22"), 5)
    p.e(92, 108, 8, 9, C("#1c1208")); p.r(83, 116, 18, 13, C("#1450c8"))
    for k in range(3): p.line([(138+k*19, 96), (138+k*19, 154)], C("#34383e"), 4)
    v4_dither(p, 132, 100, 58, 46, C("#454a52"), 11, 3)
    p.poly([(132, 132), (212, 118), (220, 132), (142, 150)], C("#454a52"))  # cánh phụ
    p.poly([(132, 132), (212, 118), (214, 126), (140, 142)], C("#a8adb4"))
    v4_rect(p, 154, 148, 62, 28, C("#34383e"), 2)               # cụm tên lửa
    p.r(154, 148, 62, 8, C("#6e7278"))
    for k in range(3):
        p.e(164, 157+k*8, 6, 4, C("#0a0c10")); p.e(164, 157+k*8, 2, 2, C("#ff3c2e"))
    v4_rect(p, 96, 156, 48, 20, C("#26292e"), 2)
    p.line([(98, 170), (36, 184)], C("#22262e"), 11)            # súng mũi
    p.line([(98, 167), (42, 180)], C("#5d6672"), 4)
    v4_rect(p, 22, 176, 17, 15, C("#121418"), 2)
    p.e(50, 142, 6, 6, C("#ffd97a")); p.e(50, 142, 2, 2, C("#ffffff"))
    p.limb(92, 170, 78, 208, 8, C("#26292e")); p.limb(168, 170, 182, 208, 8, C("#26292e"))
    p.line([(42, 214), (214, 214)], C("#181c22"), 9)
    p.line([(42, 211), (214, 211)], C("#6e7278"), 3)
    v4_socket(p, 128, 138, 15)
    out["boss_s1.png"] = p.img
    # ---- S2 pháo đài xe tăng top-down 320x260, nòng xuống, lõi giữa ----
    p = P(320, 260)
    p.e(160, 136, 152, 112, C("#000000", 80))
    _tracks(p, 14, 22, 54, 216); _tracks(p, 252, 22, 54, 216)
    v4_poly(p, [(64, 18), (256, 18), (274, 86), (264, 242), (56, 242), (46, 86)],
            C("#454a52"), 3)
    v4_poly(p, [(72, 26), (248, 26), (262, 86), (254, 234), (66, 234), (58, 86)],
            C("#6e7278"), 0, C("#6e7278"))
    p.poly([(66, 196), (254, 196), (254, 234), (66, 234)], C("#8a8f96"))
    for k in range(7):
        px = 70+k*26
        p.poly([(px, 234), (px+14, 234), (px+7, 214), (px-7, 214)],
               C("#e8b93a" if k % 2 else "#181818"))
    v4_rect(p, 84, 36, 152, 34, C("#454a52"), 2)
    for k in range(6): p.r(94+k*25, 44, 17, 18, C("#181c22"))
    p.r(84, 36, 152, 6, C("#a8adb4"))
    for gx in (98, 222):
        v4_turret(p, gx, 126, 42)
        v4_cannon(p, gx, 140, 92, 22, down=True)
        p.e(gx-18, 112, 9, 9, C("#34383e")); p.e(gx-18, 112, 4, 4, C("#181c22"))
    v4_dither(p, 76, 78, 168, 110, C("#565a60"), 13, 3)
    for rx in range(82, 244, 27):
        p.e(rx, 82, 4, 4, C("#c8ccd2")); p.e(rx, 188, 4, 4, C("#34383e"))
    v4_rect(p, 136, 76, 48, 18, C("#c81e2e"), 2); p.r(136, 76, 48, 5, C("#ff7a6e"))
    v4_socket(p, 160, 138, 23)
    p.e(80, 224, 7, 7, C("#ffd97a")); p.e(240, 224, 7, 7, C("#ffd97a"))
    out["boss_s2.png"] = p.img
    # ---- S3 tường pháo đài rừng 320x340, lõi giữa (160,190) ----
    p = P(320, 340)
    v4_metal_block(p, 34, 58, 252, 282, "#7a7f86", "#454a52", "#c8ccd2")
    p.r(34, 58, 252, 20, C("#565a60"))
    for x in range(52, 280, 38): p.e(x, 68, 5, 5, C("#ff3c2e"))
    # khoang giữa tối + mạch cyan
    v4_poly(p, [(104, 92), (216, 92), (248, 150), (216, 252), (104, 252), (72, 150)],
            C("#101820"), 3)
    for sgn in (-1, 1):
        p.line([(160+sgn*70, 120), (160+sgn*34, 158), (160+sgn*58, 214)],
               C("#1e9ec8"), 6)
        p.line([(160+sgn*70, 120), (160+sgn*34, 158), (160+sgn*58, 214)],
               C("#6ef3ff"), 2)
        for yy in (128, 176, 224):
            p.e(160+sgn*62, yy, 5, 5, C("#6ef3ff"))
    for gx, gy in [(70, 128), (250, 128), (70, 262), (250, 262)]:
        v4_turret(p, gx, gy, 30)
    v4_cannon(p, 66, 128, 62, 18); v4_cannon(p, 66, 262, 62, 18)
    v4_socket(p, 160, 190, 30, ring="#34383e")
    p.d.ellipse([112, 142, 208, 238], outline=C("#8a8f96"), width=6)
    for k in range(6):
        a = k*6.2832/6
        p.e(160+math.cos(a)*48, 190+math.sin(a)*48, 6, 6, C("#1e9ec8"))
    v4_rect(p, 52, 288, 216, 30, C("#26292e"), 2)
    for k in range(8): p.r(62+k*26, 296, 16, 14, C("#1e9ec8", 190))
    # rừng phủ nóc + chân đá/cỏ
    v4_canopy(p, -10, -4, 340)
    for x in (46, 150, 258):
        p.line([(x, 58), (x-12, 150), (x+8, 226)], C("#0a5216"), 5)
        for yy in range(84, 220, 42): p.e(x-6, yy, 8, 5, C("#14962e"))
    v4_rock(p, [(0, 340), (30, 306), (120, 322), (210, 304), (320, 326), (320, 340)],
            "#5e4a2a", "#382a14", "#8a6e42")
    for x in range(4, 316, 14):
        p.poly([(x, 330), (x+5, 312), (x+11, 330)], C("#1ec83e"))
    out["boss_s3.png"] = p.img
    # ---- S4 máy lõi xanh trong hang 300x340, lõi (150,176) ----
    p = P(300, 340)
    v4_rock(p, [(6, 340), (18, 120), (70, 40), (150, 18), (232, 42), (288, 130), (294, 340)],
            "#4a3826", "#2a1e12", "#6e543a")
    for x in (36, 238):
        p.r(x, 70, 28, 270, C("#0a5e34")); p.r(x, 70, 10, 270, C("#2ee88a"))
        p.r(x-8, 52, 44, 26, C("#0e7a42")); p.r(x-8, 52, 44, 8, C("#2ee88a"))
        for yy in range(120, 320, 52): p.e(x+14, yy, 5, 5, C("#c9ffd9"))
    p.r(28, 52, 244, 26, C("#0e7a42")); p.r(28, 52, 244, 8, C("#2ee88a"))
    p.line([(64, 120), (116, 176), (64, 252)], C("#0e7a42"), 14)
    p.line([(236, 120), (184, 176), (236, 252)], C("#0e7a42"), 14)
    v4_turret(p, 66, 118, 27, "#0e7a42", "#2ee88a", "#0a3a22")
    v4_turret(p, 66, 258, 27, "#0e7a42", "#2ee88a", "#0a3a22")
    v4_cannon(p, 60, 118, 56, 17); v4_cannon(p, 60, 258, 56, 17)
    # lõi xanh lớn
    v4_ell(p, 150, 176, 72, 72, C("#0a3a22"), 4)
    v4_ell(p, 150, 176, 60, 60, C("#0e7a42"), 0, C("#0e7a42"))
    for k in range(8):
        a = k*6.2832/8
        p.line([(150+math.cos(a)*30, 176+math.sin(a)*30),
                (150+math.cos(a)*56, 176+math.sin(a)*56)], C("#2ee88a"), 7)
        p.e(150+math.cos(a)*58, 176+math.sin(a)*58, 6, 6, C("#c9ffd9"))
    p.e(150, 176, 40, 40, C("#2ee88a", 90))
    _glow_core(p, 150, 176, 30, outer="#12c85e", mid="#5eff9a", inner="#eaffea")
    v4_rect(p, 76, 292, 148, 34, C("#0a3a22"), 2)
    for k in range(5): p.r(88+k*28, 300, 18, 18, C("#2ee88a", 200))
    for x in range(20, 290, 36):
        p.poly([(x, 340), (x+13, 306), (x+28, 340)], C("#5e4630"))
    out["boss_s4.png"] = p.img
    # ---- S5 máy tím bánh lớn 340x300, lõi (196,150) ----
    p = P(340, 300)
    for cx, rr in [(96, 58), (248, 66)]:                        # bánh xe gai
        v4_ell(p, cx, 300-rr, rr, rr, C("#2a0640"), 4)
        v4_ell(p, cx, 300-rr, rr*.72, rr*.72, C("#5e1e7a"), 0, C("#5e1e7a"))
        for k in range(10):
            a = k*6.2832/10
            p.poly([(cx+math.cos(a)*rr*.8, 300-rr+math.sin(a)*rr*.8),
                    (cx+math.cos(a+.16)*rr*1.04, 300-rr+math.sin(a+.16)*rr*1.04),
                    (cx+math.cos(a+.32)*rr*.8, 300-rr+math.sin(a+.32)*rr*.8)],
                   C("#420a5e"))
            p.line([(cx, 300-rr), (cx+math.cos(a)*rr*.68, 300-rr+math.sin(a)*rr*.68)],
                   C("#a81ec8"), 8)
        v4_ell(p, cx, 300-rr, rr*.3, rr*.3, C("#d82ee8"), 3)
        p.e(cx, 300-rr, rr*.13, rr*.13, C("#ffe27a"))
    v4_poly(p, [(52, 196), (70, 92), (150, 52), (262, 58), (308, 116),
                (292, 198), (210, 222), (96, 220)], C("#6e128a"), 3)
    v4_poly(p, [(70, 92), (150, 52), (262, 58), (282, 92), (104, 104), (60, 140)],
            C("#8a1eb0"), 0, C("#8a1eb0"))
    v4_poly(p, [(52, 196), (292, 198), (210, 222), (96, 220)], C("#420a5e"), 0, C("#420a5e"))
    for x in range(84, 292, 42):
        p.line([(x, 84), (x-8, 196)], C("#420a5e"), 5)
    v4_dither(p, 76, 110, 200, 76, C("#5e1e7a"), 13, 4)
    v4_turret(p, 96, 108, 30, "#7a2ea0", "#d82ee8", "#420a5e")
    v4_cannon(p, 88, 108, 82, 20)
    v4_turret(p, 112, 176, 24, "#7a2ea0", "#d82ee8", "#420a5e")
    v4_cannon(p, 104, 176, 66, 16)
    p.r(272, 14, 26, 52, C("#5e1e7a")); p.r(272, 14, 9, 52, C("#a81ec8"))  # ống xả
    p.r(266, 6, 38, 14, C("#420a5e")); p.e(285, 13, 10, 5, C("#18062a"))
    v4_rect(p, 216, 84, 62, 34, C("#420a5e"), 2)
    for k in range(3): p.r(224, 91+k*10, 46, 5, C("#d82ee8"))
    v4_socket(p, 196, 150, 26, ring="#420a5e")
    for x in range(70, 300, 34): p.e(x, 210, 5, 5, C("#e85eff"))
    out["boss_s5.png"] = p.img
    # ---- S6 sọ alien khổng lồ top-down 340x300, lõi trán (170,104) ----
    p = P(340, 300)
    p.e(170, 158, 158, 128, C("#000000", 80))
    for sgn in (-1, 1):                                         # cánh tay/cánh hai bên
        cx = 170+sgn*86
        v4_poly(p, [(cx, 96), (170+sgn*168, 30), (170+sgn*150, 104),
                    (170+sgn*166, 150), (170+sgn*118, 158), (cx, 150)],
                C("#3a2e3e"), 3)
        p.line([(cx, 112), (170+sgn*152, 52)], C("#8a8f96"), 7)
        p.line([(cx, 128), (170+sgn*140, 104)], C("#6e5a72"), 5)
        p.line([(cx, 142), (170+sgn*132, 146)], C("#6e5a72"), 5)
        p.line([(cx, 132), (170+sgn*146, 128)], C("#a81e2e"), 6)
        v4_tentacle(p, [(170+sgn*104, 196), (170+sgn*152, 228), (170+sgn*132, 272)],
                    17, "#6e7278", "#34383e", "#a8adb4")
        for k in range(3):                                      # vuốt
            p.poly([(170+sgn*(120+k*14), 268), (170+sgn*(128+k*14), 292),
                    (170+sgn*(138+k*14), 266)], C("#e8e0cc"))
    # hộp sọ
    v4_ell(p, 170, 138, 104, 112, C("#c8c2b2"), 4)
    v4_ell(p, 138, 96, 64, 62, C("#e8e2d2"), 0, C("#e8e2d2"))
    v4_ell(p, 214, 176, 56, 62, C("#a8a292"), 0, C("#a8a292"))
    for k in range(7):                                          # gai đỉnh sọ
        x = 96+k*25
        p.poly([(x, 52-((k*17) % 18)), (x+12, 8), (x+25, 50-((k*13) % 16))], C("#8a8474"))
    p.line([(104, 78), (146, 112), (128, 150)], C("#6e6858"), 5)  # vết nứt
    p.line([(146, 112), (188, 96)], C("#6e6858"), 4)
    p.line([(238, 92), (214, 140), (236, 176)], C("#6e6858"), 5)
    v4_dither(p, 92, 52, 156, 150, C("#a8a292"), 14, 4)
    for ex in (124, 216):                                       # hốc mắt đỏ
        v4_ell(p, ex, 150, 31, 36, C("#18060a"), 4)
        v4_ell(p, ex, 150, 21, 26, C("#7a0e1a"), 0, C("#7a0e1a"))
        p.e(ex, 152, 11, 14, C("#ff3c2e")); p.e(ex-4, 144, 4, 5, C("#ffffff"))
        p.line([(ex-30, 112), (ex+28, 124)], C("#8a8474"), 9)   # gờ mày
    v4_poly(p, [(170, 176), (188, 212), (152, 212)], C("#18060a"), 3)  # hốc mũi
    p.line([(96, 226), (244, 226)], C("#6e6858"), 6)
    for k in range(8):                                          # răng dưới
        x = 104+k*17
        p.poly([(x, 228), (x+8, 264-((k % 2)*10)), (x+16, 228)], C("#f2ecd8"))
        p.line([(x+8, 230), (x+8, 254)], C("#a8a292"), 2)
    for sgn in (-1, 1):                                         # mạch đỏ trên sọ
        p.line([(170+sgn*24, 62), (170+sgn*62, 104), (170+sgn*48, 150)], C("#a81e2e"), 6)
        p.line([(170+sgn*24, 62), (170+sgn*62, 104), (170+sgn*48, 150)], C("#e83a2e"), 2)
    v4_socket(p, 170, 104, 21, ring="#6e6858")
    out["boss_s6.png"] = p.img
    # ---- S7 tim/mắt alien tím 300x340, lõi mắt (150,168) ----
    p = P(300, 340)
    for sgn in (-1, 1):
        v4_tentacle(p, [(150+sgn*78, 120), (150+sgn*138, 84), (150+sgn*126, 24)],
                    22, "#6e128a", "#38064e", "#c82ee8")
        v4_tentacle(p, [(150+sgn*88, 220), (150+sgn*142, 262), (150+sgn*118, 326)],
                    20, "#5e1e7a", "#2a0640", "#a81ec8")
        for k in range(4):
            p.e(150+sgn*(104+k*9), 96-k*20, 5, 5, C("#7dff9a"))
    v4_ell(p, 150, 176, 112, 142, C("#6e128a"), 4)
    v4_ell(p, 112, 118, 70, 86, C("#8a1eb0"), 0, C("#8a1eb0"))
    v4_ell(p, 196, 238, 62, 76, C("#4a0a66"), 0, C("#4a0a66"))
    for k in range(9):                                          # gai quanh thân
        a = math.radians(150+k*30)
        bx, by = 150+math.cos(a)*104, 176+math.sin(a)*132
        p.poly([(bx-11, by), (150+math.cos(a)*132, 176+math.sin(a)*158), (bx+11, by)],
               C("#420a5e"))
    v4_dither(p, 62, 62, 176, 228, C("#5e1e7a"), 13, 4)
    for px, py in [(76, 110), (224, 110), (70, 246), (230, 246)]:
        v4_ell(p, px, py, 19, 24, C("#7dff9a", 90), 2)
        p.e(px, py, 12, 16, C("#3ec85e")); p.e(px-4, py-7, 4, 5, C("#eaffea"))
    for sgn in (-1, 1):
        p.line([(150+sgn*88, 292), (150+sgn*44, 232), (150+sgn*30, 196)], C("#d82ee8"), 6)
    # mắt tim khổng lồ
    v4_ell(p, 150, 168, 66, 78, C("#fff2e0"), 4)
    v4_ell(p, 150, 168, 48, 60, C("#d82ee8"), 0, C("#d82ee8"))
    v4_ell(p, 150, 168, 27, 40, C("#38064e"), 0, C("#38064e"))
    _glow_core(p, 150, 168, 20, outer="#c81e6e", mid="#ff5e9a", inner="#ffe27a")
    p.e(128, 128, 11, 15, C("#ffffff", 230))
    for k in range(7):                                          # răng quanh miệng dưới
        x = 96+k*18
        p.poly([(x, 282), (x+9, 312), (x+18, 282)], C("#f2ecd8"))
    p.d.arc([88, 252, 212, 322], 15, 165, fill=C("#38064e"), width=8)
    out["boss_s7.png"] = p.img
    # ---- S8 lõi alien cuối 320x360, lõi (160,182) ----
    p = P(320, 360)
    for sgn in (-1, 1):
        v4_tentacle(p, [(160+sgn*88, 130), (160+sgn*150, 92), (160+sgn*140, 26)],
                    24, "#5e1436", "#2a0a1e", "#c83a5e")
        v4_tentacle(p, [(160+sgn*96, 248), (160+sgn*152, 292), (160+sgn*124, 348)],
                    22, "#4a0f2c", "#20081a", "#a81e4a")
        # sừng/xương sườn lớn
        v4_poly(p, [(160+sgn*58, 96), (160+sgn*92, 62), (160+sgn*140, 14),
                    (160+sgn*150, 22), (160+sgn*112, 76), (160+sgn*86, 108)],
                C("#c8b8a8"), 3)
        p.line([(160+sgn*76, 88), (160+sgn*132, 30)], C("#f2e8da"), 5)
        for yy in (150, 204, 258):
            p.d.arc([160+sgn*40-70, yy-44, 160+sgn*40+70, yy+44],
                    300 if sgn > 0 else 120, 60 if sgn > 0 else 240,
                    fill=C("#a89888"), width=11)
    v4_ell(p, 160, 188, 116, 150, C("#4a0f2c"), 4)
    v4_ell(p, 118, 124, 72, 92, C("#6e1436"), 0, C("#6e1436"))
    v4_ell(p, 208, 256, 64, 80, C("#380a24"), 0, C("#380a24"))
    for k in range(11):
        a = math.radians(140+k*26)
        bx, by = 160+math.cos(a)*108, 188+math.sin(a)*142
        p.poly([(bx-12, by), (160+math.cos(a)*138, 188+math.sin(a)*168), (bx+12, by)],
               C("#2a0a1e"))
    v4_dither(p, 66, 66, 188, 244, C("#5e1436"), 13, 4)
    for px, py, rr in [(72, 118, 24), (248, 118, 24), (66, 262, 20), (254, 262, 20)]:
        v4_ell(p, px, py, rr, rr*1.25, C("#7a1226"), 3)
        p.e(px, py, rr*.62, rr*.8, C("#c81e3e")); p.e(px-rr*.25, py-rr*.35, rr*.22, rr*.3, C("#ffb0b8"))
    for sgn in (-1, 1):
        p.line([(160+sgn*96, 316), (160+sgn*48, 246), (160+sgn*34, 206)], C("#ff3c5e"), 6)
        p.line([(160+sgn*84, 74), (160+sgn*44, 128), (160+sgn*34, 160)], C("#a81e3e"), 6)
    # tim lõi phát sáng
    v4_ell(p, 160, 182, 72, 84, C("#2a0a1e"), 4)
    v4_ell(p, 160, 182, 60, 72, C("#7a1226"), 0, C("#7a1226"))
    v4_poly(p, [(160, 238), (104, 176), (112, 128), (146, 116), (160, 134),
                (174, 116), (208, 128), (216, 176)], C("#c81e3e"), 3)
    v4_poly(p, [(160, 238), (104, 176), (112, 128), (146, 116), (160, 134)],
            C("#a81e2e"), 0, C("#a81e2e"))
    _glow_core(p, 160, 182, 27)
    p.e(132, 142, 12, 16, C("#ffffff", 220))
    for k in range(7):
        x = 106+k*18
        p.poly([(x, 306), (x+9, 338), (x+18, 306)], C("#e8dcc8"))
    out["boss_s8.png"] = p.img
    for name, img in out.items():
        v4_save(img, name, pix=2)
    return {k: v4_pix(v, 2) for k, v in out.items()}

V4_BOSS = v4_bosses()

def v4_fit_legacy(img, w, h, name, bottom=True):
    """Bản sao vừa khung cũ (giữ tên/kích thước boss v3 vẫn chạy)."""
    sc = min(w/img.width, h/img.height)
    nw, nh = max(1, int(img.width*sc)), max(1, int(img.height*sc))
    small = img.resize((nw, nh), Image.NEAREST)
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    canvas.alpha_composite(small, ((w-nw)//2, h-nh if bottom else (h-nh)//2))
    save(canvas, name)

v4_fit_legacy(V4_BOSS["boss_s1.png"], 280, 220, "boss_heli.png", bottom=False)
v4_fit_legacy(V4_BOSS["boss_s2.png"], 260, 200, "td_boss_tank.png", bottom=False)
v4_fit_legacy(V4_BOSS["boss_s6.png"], 260, 220, "td_boss_alien.png", bottom=False)
v4_fit_legacy(V4_BOSS["boss_s3.png"], 190, 300, "boss0.png")
v4_fit_legacy(V4_BOSS["boss_s7.png"], 210, 320, "boss1.png")
v4_fit_legacy(V4_BOSS["boss_s4.png"], 200, 340, "boss2.png")
v4_fit_legacy(V4_BOSS["boss_s5.png"], 220, 310, "boss3.png")
v4_fit_legacy(V4_BOSS["boss_s8.png"], 230, 350, "boss4.png")

print("DONE v4")
