# MedSim Lab app icon: the front of a bedside monitor - off-white casing,
# recessed dark screen with an ECG trace, teal power key.
from PIL import Image, ImageDraw, ImageFilter
S = 1024
def rr(d, box, r, **k): d.rounded_rectangle(box, r, **k)
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
# drop shadow
sh = Image.new('RGBA', (S, S), (0, 0, 0, 0)); rr(ImageDraw.Draw(sh), (100, 120, 924, 944), 185, fill=(0, 0, 0, 110))
img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(22)))
d = ImageDraw.Draw(img)
# casing with a darker lower lip (moulded plastic)
rr(d, (100, 100, 924, 924), 185, fill=(201, 204, 195))
rr(d, (100, 100, 924, 910), 185, fill=(238, 239, 234))
# bezel + screen
rr(d, (176, 200, 848, 664), 54, fill=(43, 48, 47))
rr(d, (196, 220, 828, 644), 38, fill=(11, 21, 19))
# grid
for x in range(236, 828, 48): d.line((x, 232, x, 632), fill=(22, 40, 36), width=2)
for y in range(244, 644, 48): d.line((208, y, 816, y), fill=(22, 40, 36), width=2)
# ECG trace
pts = [(212, 470), (300, 470), (330, 450), (360, 470), (410, 470), (432, 492), (468, 300), (504, 560), (528, 470), (590, 470), (640, 432), (700, 470), (812, 470)]
glow = Image.new('RGBA', (S, S), (0, 0, 0, 0)); ImageDraw.Draw(glow).line(pts, fill=(90, 220, 170, 160), width=30, joint='curve')
img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(14)))
d = ImageDraw.Draw(img); d.line(pts, fill=(140, 240, 200), width=14, joint='curve')
# controls: three keys + teal power key
for i, x in enumerate((236, 356, 476)):
    rr(d, (x, 742, x + 96, 812), 18, fill=(191, 195, 186)); rr(d, (x, 736, x + 96, 802), 18, fill=(248, 248, 244))
d.ellipse((690, 724, 790, 824), fill=(17, 80, 74)); d.ellipse((690, 716, 790, 812), fill=(28, 111, 102))
d.arc((716, 740, 764, 788), 300, 240, fill=(230, 245, 240), width=8); d.line((740, 732, 740, 762), fill=(230, 245, 240), width=8)
img.save('build/icon.png')
img.save('build/icon.ico', sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
