from PIL import Image, ImageDraw
import math
SKIN=(232,160,110,255); SKIN_D=(190,115,70,255); SKIN_L=(250,195,145,255)
INK=(20,14,10,255); HAIR=(28,18,8,255); BOOT=(24,24,24,255)
def tuck(pants, pants_d, pants_l, band):
    # canvas 64x72, tucked ball centered (32,34), bbox ~46x46
    im=Image.new('RGBA',(64,72),(0,0,0,0)); d=ImageDraw.Draw(im)
    # back / torso curled (big skin arc left-top)
    d.ellipse([10,12,46,50],fill=SKIN,outline=INK,width=2)
    d.ellipse([13,15,34,40],fill=SKIN_L)
    d.polygon([(14,20),(26,14),(24,44),(13,42)],fill=SKIN_D)
    # ammo belt diagonal
    d.line([(16,22),(34,42)],fill=(74,47,22,255),width=5)
    # head right, tucked down
    d.ellipse([36,14,56,34],fill=SKIN,outline=INK,width=2)
    d.pieslice([36,12,56,30],180,360,fill=HAIR)
    d.rectangle([35,20,57,25],fill=band)          # bandana
    d.rectangle([35,20,57,22],fill=tuple(min(255,c+60) for c in band[:3])+(255,))
    d.polygon([(36,22),(24,16),(26,24),(36,26)],fill=band)  # tails
    d.rectangle([48,27,51,30],fill=INK)           # eye
    # thighs (pants) front-bottom
    d.ellipse([24,36,54,56],fill=pants,outline=INK,width=2)
    d.ellipse([30,38,50,50],fill=pants_l)
    d.polygon([(24,44),(38,40),(36,56),(25,54)],fill=pants_d)
    # shins folded + boots
    d.rectangle([18,48,38,56],fill=pants_d,outline=INK)
    d.rectangle([14,54,34,60],fill=BOOT)
    d.rectangle([30,52,50,58],fill=BOOT)
    d.rectangle([30,52,50,54],fill=(77,77,77,255))
    # arm wrapping shins
    d.line([(42,30),(50,44),(40,54)],fill=SKIN,width=7)
    d.ellipse([36,50,44,58],fill=SKIN_L,outline=INK)
    # gun held across body (diagonal, attached)
    d.line([(20,48),(48,30)],fill=(18,20,24,255),width=6)
    d.line([(42,33),(54,26)],fill=(10,12,16,255),width=4)
    return im
for name,pants,pd,pl,band in [
 ('player.png',(20,80,200,255),(10,46,122,255),(46,122,232,255),(20,80,200,255)),
 ('player2.png',(216,46,20,255),(138,20,8,255),(240,104,40,255),(216,46,20,255))]:
    path='/home/hatch/workspace/game-chien-binh-thep-phaser/public/assets/'+name
    sheet=Image.open(path).convert('RGBA')
    base=tuck(pants,pd,pl,band)
    sq=base.crop((0,4,64,68))
    def rot(img):
        out=Image.new('RGBA',(64,72),(0,0,0,0)); out.alpha_composite(img,(0,4)); return out
    frames=[base, rot(sq.transpose(Image.ROTATE_270)),
      rot(sq.transpose(Image.ROTATE_180)), rot(sq.transpose(Image.ROTATE_90))]
    # frame 9 = tuck 0 độ (thay khung cũ bị cắt mép)
    sheet.paste(Image.new('RGBA',(64,72),(0,0,0,0)),(9*64,0))
    sheet.alpha_composite(base,(9*64,0))
    if sheet.width < 15*64:
        sheet=sheet.crop((0,0,15*64,72))
    for i,f in enumerate(frames):
        x=(11+i)*64
        sheet.paste(Image.new('RGBA',(64,72),(0,0,0,0)),(x,0))
        sheet.alpha_composite(f,(x,0))
    sheet.save(path)
    print(name, sheet.size)
    # preview strip
    prev=Image.new('RGBA',(64*4,72),(30,30,40,255))
    for i,f in enumerate(frames): prev.alpha_composite(f,(i*64,0))
    prev.resize((512,144),Image.NEAREST).save('/tmp/tuck-'+name)
