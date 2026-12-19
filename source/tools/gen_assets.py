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

print("DONE")
