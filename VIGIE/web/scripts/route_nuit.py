"""Pré-rendu procédural de la route pour les appareils sans WebGL."""
from pathlib import Path
import math
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageChops

rng = random.Random(42)
w, h = 1680, 960
y, x = np.mgrid[:h, :w]
halo = np.exp(-((x-1100)/530)**2-((y-460)/135)**2)
noise = np.random.default_rng(42).normal(0, 1.4, (h,w))
sky = np.stack([8+32*halo+noise,13+24*halo+noise,22+20*halo+noise],axis=2)
im = Image.fromarray(np.uint8(np.clip(sky,0,255)))
d = ImageDraw.Draw(im)
for layer in range(2):
    ridge = [(i, 470-20*layer-18*math.sin(i/115+layer)-9*math.sin(i/60)-rng.randrange(6)) for i in range(0,w+10,8)]
    d.polygon(ridge+[(w,h),(0,h)],fill=(17-layer*5,24-layer*5,32-layer*6))
light = Image.new('RGB',im.size)
ink = ImageDraw.Draw(light)
def road(t, lane):
    return (1130+130*math.sin(5*t)*math.exp(-2*t)-660*t*t+lane*1100*t, 462+590*t**1.25)
for lane in [-1.18,-1.12,-.52,0,.52,1.12,1.18]:
    d.line([road(i/250,lane) for i in range(251)],fill=(60,65,67),width=2)
for _ in range(110):
    side = rng.choice([-1,1])
    lane = side*rng.uniform(.12,.96)
    start = rng.uniform(.002,.55)
    end = min(1,start+rng.uniform(.04,.7))
    color = rng.choice([(255,49,24),(246,108,25),(138,33,26)]) if side>0 else rng.choice([(95,166,183),(187,209,202),(78,103,133)])
    ink.line([road(t,lane) for t in np.linspace(start,end,100)],fill=color,width=rng.randrange(1,4))
for t in np.geomspace(.018,.95,22):
    for side in [-1,1]:
        bx,by=road(t,side*1.35)
        top=by-400*t
        d.line([(bx,by),(bx,top),(bx-side*38*t,top-6*t)],fill=(76,74,66),width=max(1,int(6*t)))
        r=1+5*t
        px=bx-side*38*t
        ink.ellipse((px-r,top-8*t-r,px+r,top-8*t+r),fill=(255,190,90))
for size,opacity in [(22,.9),(6,.9),(2,.7),(0,.78)]:
    im=ImageChops.add(im,Image.blend(Image.new('RGB',im.size),light.filter(ImageFilter.GaussianBlur(size)),opacity))
out=Path(__file__).resolve().parents[1]/'public'/'route-nuit.webp'
im.save(out,quality=91)

