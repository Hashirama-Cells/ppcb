"""Paint the fight's backdrop: the top of one of the flight's paper lanterns, high over the pine forest.

python3 tools/paint.py <folder with the downloads> art/

All lighting is worked out here once; the game only shows the finished flat pictures.
Photo sources (all CC0, polyhaven.com): approaching_storm (sky), weathered_brown_planks,
rusty_metal_02, rough_linen. Lantern shape and colours follow the flying game (game/art.js).
"""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, os.path.dirname(__file__))
from hdr import read_hdr

SRC, OUT = sys.argv[1], sys.argv[2]
W, H, HOR, F, CAM = 900, 1800, 720, 1800.0, 2.1
DECK_D, R, LIP, DECK_Y0 = 7.2, 2.6, 0.26, 1040
LAMPS = [(-1.92, 1.45, 9.2), (2.12, 1.9, 9.8)]        # the two near lanterns: across, up, away
rng = np.random.default_rng(23)

def photo(name, linear=True):
    a = np.asarray(Image.open(f'{SRC}/{name}.jpg').convert('RGB'), float) / 255
    return a ** 2.2 if linear else a

def pyramid(a, levels=7):
    out = [a]
    for _ in range(levels - 1):
        h, w = out[-1].shape[:2]
        out.append(out[-1][:h // 2 * 2, :w // 2 * 2].reshape(h // 2, 2, w // 2, 2, -1).mean((1, 3)))
    return out

def bilinear(a, u, v):                      # u, v in tiles; wraps
    h, w = a.shape[:2]
    x, y = (u % 1) * w - 0.5, (v % 1) * h - 0.5
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    g = lambda i, j: a[(y0 + j) % h, (x0 + i) % w]
    return (g(0, 0) * (1 - fx) + g(1, 0) * fx) * (1 - fy) + (g(0, 1) * (1 - fx) + g(1, 1) * fx) * fy

def sample(pyr, u, v, lod):
    lod = np.clip(lod, 0, len(pyr) - 1.001)
    base = lod.astype(int)
    out = np.zeros(u.shape + (pyr[0].shape[2],))
    for l in np.unique(base):
        m = base == l
        t = (lod[m] - l)[..., None]
        out[m] = bilinear(pyr[l], u[m], v[m]) * (1 - t) + bilinear(pyr[l + 1], u[m], v[m]) * t
    return out

def noise(x, y):
    xi, yi = np.floor(x), np.floor(y)
    fx, fy = x - xi, y - yi
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    h = lambda i, j: ((np.sin((xi + i) * 127.1 + (yi + j) * 311.7) * 43758.5453) % 1)
    return (h(0, 0) * (1 - fx) + h(1, 0) * fx) * (1 - fy) + (h(0, 1) * (1 - fx) + h(1, 1) * fx) * fy

def fbm(x, y, n=4):
    s, a = 0, 0.5
    for i in range(n):
        s = s + a * noise(x * 2 ** i + i * 17.3, y * 2 ** i)
        a *= 0.5
    return s / (1 - 0.5 ** n)

def film(c):                                # drain a little colour, filmic curve, screen gamma
    grey = (c @ np.array([0.21, 0.72, 0.07]))[..., None]
    c = np.clip(grey + (c - grey) * 0.82, 0, None)
    c = np.clip((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0, 1)
    return (c ** (1 / 2.2) * 255 + rng.random(c.shape[:2])[..., None] - 0.5).clip(0, 255).astype(np.uint8)

def srgb(hexes):
    return np.array([[int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)] for h in hexes]) ** 2.2

def ramp(t, stops, colours):
    return np.stack([np.interp(t, stops, colours[:, k]) for k in range(3)], -1)

def norm(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def save(name, rgb, alpha=None, q=82):
    im = Image.fromarray(film(rgb))
    if alpha is not None:
        im.putalpha(Image.fromarray((np.clip(alpha, 0, 1) * 255).astype(np.uint8)))
        im.save(f'{OUT}/{name}', quality=q, method=6, alpha_quality=90)
    elif name.endswith('.webp'):
        im.save(f'{OUT}/{name}', quality=q, method=6)
    else:
        im.save(f'{OUT}/{name}', quality=q)

# ---------------------------------------------------------------- storm sky in the flight's teal
def sky():
    env = read_hdr(f'{SRC}/sky2k.hdr')
    eh, ew = env.shape[:2]
    sy, sx = np.mgrid[0:H, 0:W].astype(float)
    az = (0.53 + (sx / W - 0.5) * 0.31) % 1
    el = 3 + np.clip(860 - sy, 0, None) / 860 * 50
    u, v = az * ew, (90 - el) / 180 * eh
    x0, y0 = u.astype(int) % ew, np.clip(v.astype(int), 0, eh - 2)
    fx, fy = (u - np.floor(u))[..., None], (v - np.floor(v))[..., None]
    c = (env[y0, x0] * (1 - fx) + env[y0, (x0 + 1) % ew] * fx) * (1 - fy) + (env[y0 + 1, x0] * (1 - fx) + env[y0 + 1, (x0 + 1) % ew] * fx) * fy
    lum = c @ np.array([0.21, 0.72, 0.07])
    lum = lum / (lum + np.median(lum) * 2.2)
    blur = np.asarray(Image.fromarray((lum * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(40)), float) / 255
    lum = np.clip(blur * 0.8 + (lum - blur) * 2.2 + (lum - 0.3) * 0.25, 0, 1)
    billow = fbm(sx / 190 + fbm(sx / 90, sy / 90) * 1.6, sy / 110, 5)
    lum = np.clip(lum * (0.35 + 1.35 * billow), 0, 1)
    col = ramp(lum, [0, 0.25, 0.55, 1], srgb(['03090d', '0b232b', '2b555c', '8fb3b0']))
    col *= ((smooth(-120, 620, sy) * 0.8 + 0.2) * 0.2)[..., None]                          # night, under a lid of black cloud
    low = np.exp(-((sy - 722) / 70) ** 2) * (0.5 + 0.5 * fbm(sx / 130, sy / 26))
    col = col + low[..., None] * srgb(['4f7d80'])[0] * 0.42                                # cold light along the horizon
    col = col + (np.exp(-((sy - 748) / 26) ** 2) * fbm(sx / 210 + 7, sy / 18))[..., None] * srgb(['8a5a34'])[0] * 0.22
    below = smooth(735, 1000, sy)[..., None]
    return col * (1 - below) + ramp(sy, [735, 1000, H], srgb(['0d2128', '060f13', '020507'])) * below

# ---------------------------------------------------------------- the forest, a long way down
def forest():
    S, top = 2, 660
    hh = 760
    layer = Image.new('RGBA', (W * S, hh * S), (0, 0, 0, 0))
    def mist(y, spread, colour, strength):
        yy, xx = np.mgrid[0:hh, 0:W].astype(float)
        a = np.exp(-((yy + top - y) / spread) ** 2) * (0.35 + 0.9 * fbm(xx / 170 + y, (yy + top) / 40)) * strength
        rgb = np.zeros((hh, W, 4), np.uint8)
        rgb[..., :3] = colour
        rgb[..., 3] = (np.clip(a, 0, 1) * 255).astype(np.uint8)
        layer.alpha_composite(Image.fromarray(rgb, 'RGBA').resize((W * S, hh * S), Image.BILINEAR))
    def pines(count, y_lo, y_hi, h_lo, h_hi, colour, lit):
        d = ImageDraw.Draw(layer)
        rows = sorted((rng.uniform(y_lo, y_hi), rng.uniform(-30, W + 30), rng.uniform(h_lo, h_hi)) for _ in range(count))
        for y, x, h in rows:
            tiers = int(max(4, min(13, h / 16)))
            half = h * rng.uniform(0.17, 0.25)
            left, right = [], []
            for k in range(1, tiers + 1):
                t = k / tiers
                yy = y - h + h * t * 0.96
                w = half * (0.18 + 0.82 * t) * rng.uniform(0.75, 1.15)
                droop = h / tiers * 0.55
                left.append((x - w, yy + droop * 0.5 + rng.uniform(-droop, droop) * 0.3)); left.append((x - w * 0.35, yy - droop * 0.1))
                right.append((x + w * rng.uniform(0.85, 1.1), yy + droop * 0.5 + rng.uniform(-droop, droop) * 0.3)); right.append((x + w * 0.35, yy - droop * 0.1))
            pts = [(x, y - h)] + right + [(x + half * 0.12, y), (x - half * 0.12, y)] + left[::-1]
            d.polygon([((px) * S, (py - top) * S) for px, py in pts], fill=colour + (255,))
            d.line([((px) * S, (py - top) * S) for px, py in [(x, y - h)] + left[::2]], fill=lit + (150,), width=max(1, int(h / 110 * S)))
    pines(520, 738, 772, 8, 22, (25, 55, 62), (50, 92, 98))
    mist(772, 24, (48, 84, 92), 0.75)
    pines(260, 786, 850, 24, 54, (16, 41, 49), (38, 76, 84))
    mist(862, 36, (40, 74, 84), 0.7)
    pines(120, 884, 990, 66, 128, (10, 29, 36), (30, 66, 76))
    mist(1005, 52, (30, 60, 70), 0.62)
    pines(70, 1070, 1400, 170, 330, (5, 16, 21), (22, 52, 62))
    # a village, to show how high this is
    d = ImageDraw.Draw(layer)
    glow = Image.new('RGBA', layer.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for cx, cy, n in [(668, 846, 30), (150, 905, 12), (420, 797, 9)]:
        for _ in range(n):
            x, y = cx + rng.normal(0, 34), cy + rng.normal(0, 7)
            r = rng.uniform(0.8, 1.9)
            colour = (255, int(rng.uniform(150, 205)), int(rng.uniform(70, 110)), 235)
            d.ellipse([(x - r) * S, (y - top - r) * S, (x + r) * S, (y - top + r) * S], fill=colour)
            gd.ellipse([(x - 6) * S, (y - top - 4) * S, (x + 6) * S, (y - top + 4) * S], fill=colour[:3] + (80,))
    layer.alpha_composite(glow.filter(ImageFilter.GaussianBlur(6 * S)))
    small = layer.resize((W, hh), Image.LANCZOS)
    small.save(f'{OUT}/forest.webp', quality=84, method=6, alpha_quality=90)
    return top

# ---------------------------------------------------------------- the lantern you are standing on
def radius_at(y):                                       # the paper bulges under the wooden cap
    return R * 0.965 + 0.6 * np.sin(np.pi * np.clip((-y - LIP) / 2.6, 0, 1))

def deck(skylin, flash):
    S = 2
    hh = H - DECK_Y0
    py, px = np.mgrid[0:hh * S, 0:W * S].astype(float)
    sx, sy = (px + 0.5) / S, (py + 0.5) / S + DECK_Y0
    a, b = (sx - 450) / F, (sy - HOR) / F
    out, alpha = np.zeros(sx.shape + (3,)), np.zeros(sx.shape)

    # the wooden top
    t = CAM / b
    X, D = a * t, t
    dist = np.sqrt(X ** 2 + (D - DECK_D) ** 2)
    top = dist <= R
    Xt, Dt, dt = X[top], D[top], dist[top]
    T = 1.8
    tex = photo('weathered_brown_planks-col')
    u, v = Dt / T, Xt / T                                # planks run away from you
    lod = np.log2(np.maximum(1, np.sqrt((Dt / F / S * 1024 / T) * (Dt * Dt / (F * S * CAM) * 1024 / T)))) - 0.3
    alb = sample(pyramid(tex), u, v, lod)
    n = sample(pyramid(photo('weathered_brown_planks-nor', False)), u, v, lod) * 2 - 1
    n = norm(np.stack([-n[..., 1] * 1.6, n[..., 2], n[..., 0] * 1.6], -1))
    rows = tex.mean((1, 2))
    seam_rows = (rows < np.percentile(rows, 7)).astype(float)
    seam = bilinear(np.repeat(seam_rows[:, None], 4, 1)[..., None], u, v)[..., 0]
    P = np.stack([Xt, np.zeros_like(Xt), Dt], -1)
    V = norm(np.array([0, CAM, 0]) - P)
    wet_low = fbm(Xt * 0.85 + 3, Dt * 0.7)
    spec = np.zeros_like(alb)
    def shine(L, colour, power, amount):
        H_ = norm(L + V)
        return (np.clip((n * H_).sum(-1), 0, 1) ** power * amount)[..., None] * colour
    moon = norm(np.array([-0.45, 0.55, 0.7])) * np.ones_like(P)
    light = np.array([0.03, 0.055, 0.07]) * (0.4 + 0.6 * n[..., 1:2])
    light = light + np.clip((n * moon).sum(-1), 0, 1)[..., None] * np.array([0.14, 0.27, 0.34])
    spec += shine(moon, np.array([0.2, 0.36, 0.45]), 40, 0.7)
    for lamp in LAMPS:
        to = np.array(lamp) - P
        d2 = (to ** 2).sum(-1)
        fall = (5.0 / (1.0 + d2))[..., None]
        light = light + np.clip((n * norm(to)).sum(-1), 0, 1)[..., None] * np.array([1.0, 0.42, 0.12]) * fall * 0.55
        spec += shine(norm(to), np.array([1.0, 0.5, 0.16]), 34, 0.8) * fall
    if flash:
        L = norm(np.array([0.3, 0.75, 0.55])) * np.ones_like(P)
        light = light + np.clip((n * L).sum(-1), 0, 1)[..., None] * np.array([0.7, 0.85, 1.0]) * 1.5 + 0.08
        spec += shine(L, np.array([0.7, 0.85, 1.0]), 26, 1.4)
    col = alb * light * 1.15 + spec * 0.34
    # warm light leaking up between the boards, from the lantern underneath
    leak = seam * smooth(0.5, 0.8, fbm(Xt * 2.3, Dt * 1.1)) * smooth(0.35, 0.75, fbm(Xt * 0.9 + 9, Dt * 0.9))
    col = col * (1 - 0.6 * seam * (1 - leak))[..., None] + leak[..., None] * np.array([0.34, 0.095, 0.012])
    col = col * (0.42 + 0.9 * fbm(Xt * 1.7 + 11, Dt * 1.3, 5))[..., None]                                       # soot and old stains
    for k in range(70):                                                                                  # gouges from old fights
        x0, d0 = rng.uniform(-2.2, 2.2), rng.uniform(5.0, 9.4)
        a0, ln = rng.uniform(-1.1, 1.1) + (1.57 if rng.random() < 0.3 else 0), rng.uniform(0.08, 0.5)
        ux_, ud_ = math.cos(a0), math.sin(a0)
        along = (Xt - x0) * ux_ + (Dt - d0) * ud_
        across = np.abs((Xt - x0) * -ud_ + (Dt - d0) * ux_)
        cut = (along > 0) & (along < ln)
        wcut = 0.009 * np.sin(np.pi * np.clip(along / ln, 0, 1))
        col[cut & (across < wcut)] *= 0.3
        col[cut & (across >= wcut) & (across < wcut * 1.8)] *= 1.5
    # rain water lying in the hollows mirrors the sky and the lanterns
    for px_, pd_, pr_ in [(-1.12, 5.42, 0.55), (1.08, 5.2, 0.45), (0.75, 8.0, 0.5)]:                    # where the lanterns mirror, and by the feet
        wet_low = wet_low + 0.3 * np.exp(-(((Xt - px_) / pr_) ** 2 + ((Dt - pd_) / (pr_ * 1.3)) ** 2))
    pud = smooth(0.56, 0.6, wet_low + (fbm(Xt * 5, Dt * 5) - 0.5) * 0.14) * smooth(R - 0.12, R - 0.3, dt)
    wet_mask = np.zeros(sx.shape)
    wet_mask[top] = pud
    tx, ty = sx[top], sy[top]
    wob_x, wob_y = (fbm(tx / 21, ty / 8) - 0.5) * 14, (fbm(tx / 37 + 5, ty / 11) - 0.5) * 10
    refl = skylin[np.clip(2 * HOR - ty + wob_y - 130, 0, H - 1).astype(int), np.clip(tx + wob_x, 0, W - 1).astype(int)]
    mirror = refl * (1.25 if not flash else 3.0) + np.array([0.002, 0.006, 0.009])
    mirror = mirror + np.exp(-((tx + wob_x * 1.6 - 620) / 34) ** 2 - ((ty + wob_y - (2 * HOR - 318)) / 30) ** 2)[..., None] * np.array([0.16, 0.19, 0.18])   # the moon, upside down
    for lx, ly, ld in LAMPS:
        ex = 450 + lx * F / ld
        ey = HOR + F * (CAM + ly) / ld                   # the lamp seen upside down in the water
        mirror = mirror + np.exp(-((tx + wob_x - ex) / 20) ** 2 - ((ty - ey) / 110) ** 2)[..., None] * np.array([1.2, 0.45, 0.08])
    rim_ = smooth(0.1, 0.5, pud) * (1 - smooth(0.5, 0.95, pud))
    col = col * (1 - 0.55 * rim_)[..., None]                                                             # the dark wet edge
    col = col * (1 - pud[..., None]) + mirror * pud[..., None]
    # the iron hoop round the edge
    ang = np.arctan2(Xt, DECK_D - Dt)
    iron = bilinear(photo('rusty_metal_02-col'), ang * R / 1.3, dt / 0.8)
    hoop = smooth(R - 0.17, R - 0.15, dt)
    ilit = np.array([0.055, 0.09, 0.11]) + (0.6 if flash else 0.0) * np.array([0.7, 0.85, 1.0])
    bolt = (((ang * R / 0.34) % 1 - 0.5) * 0.34) ** 2 + (dt - (R - 0.08)) ** 2
    metal = iron * ilit * 2.2
    metal = metal + (smooth(R - 0.04, R, dt) * (0.9 if flash else 0.25))[..., None] * np.array([0.08, 0.15, 0.19])
    metal = np.where((bolt < 0.034 ** 2)[..., None], metal * 1.3 + 0.002, metal * 0.8)
    col = col * (1 - hoop[..., None]) + metal * hoop[..., None]
    col = col * (1 - 0.45 * smooth(R - 0.34, R - 0.17, dt) * (1 - hoop))[..., None]             # grime along the hoop
    out[top], alpha[top] = col, 1

    # the thick iron-bound lip of the cap
    A = a * a + 1
    disc = (2 * DECK_D) ** 2 - 4 * A * (DECK_D ** 2 - R ** 2)
    ts = (2 * DECK_D - np.sqrt(np.clip(disc, 0, None))) / (2 * A)
    Ys = CAM - ts * b
    side = (~top) & (disc > 0) & (Ys <= 0.0) & (Ys >= -LIP)
    ang = np.arctan2(a[side] * ts[side], DECK_D - ts[side])
    ys = -Ys[side] / LIP
    iron = bilinear(photo('rusty_metal_02-col'), ang * R / 1.3, ys * 0.35)
    moon_side = np.clip(-np.sin(ang) * 0.8 + np.cos(ang) * 0.3, 0, 1)
    col = iron * (np.array([0.03, 0.05, 0.065]) + moon_side[..., None] * np.array([0.12, 0.22, 0.28]))
    col = col + (smooth(0.55, 1.0, ys) * 0.3)[..., None] * np.array([0.5, 0.14, 0.022]) * (0.2 + iron * 3)
    col = col + (np.exp(-((ys - 0.08) / 0.07) ** 2) * (0.5 if not flash else 2.0))[..., None] * np.array([0.08, 0.14, 0.18])
    bolt = (((ang * R / 0.42) % 1 - 0.5) * 0.42) ** 2 + ((ys - 0.45) * LIP) ** 2
    col = np.where((bolt < 0.042 ** 2)[..., None], col * 1.4 + 0.002, col * 0.75)
    if flash:
        col = col * 3.0
    out[side], alpha[side] = col, 1

    # the glowing paper belly, found by walking each line of sight until it meets the curve
    todo = (~top) & (~side) & (b > 0)
    ta, tb = a[todo], b[todo]
    hit = np.zeros(ta.shape)
    prev = np.ones(ta.shape)
    step = 0.02
    for k in range(int((DECK_D - 2.6) / step) + 1):
        t = 2.6 + k * step
        y = CAM - t * tb
        inside = (ta * t) ** 2 + (t - DECK_D) ** 2 - radius_at(y) ** 2
        new = (hit == 0) & (inside < 0) & (y <= -LIP) & (y >= -LIP - 2.6)
        hit = np.where(new, t - step * np.clip(inside / np.where(inside - prev == 0, -1, inside - prev), 0, 1), hit)
        prev = inside
    on = hit > 0
    th, aa, bb = hit[on], ta[on], tb[on]
    Xp, Yp, Dp = aa * th, CAM - th * bb, th
    h = -Yp - LIP
    ang = np.arctan2(Xp, DECK_D - Dp)
    nrm = norm(np.stack([np.sin(ang), -0.35 * np.cos(np.pi * np.clip(h / 2.6, 0, 1)), -np.cos(ang)], -1))
    view = norm(-np.stack([Xp, Yp - CAM, Dp], -1))
    facing = np.clip((nrm * view).sum(-1), 0, 1)
    paper = ramp(h, [0, 0.07, 0.3, 0.9, 1.8, 2.6], srgb(['240d08', '8c3216', 'e9822f', 'd96a26', '9c3c18', '33140c']))
    weave = photo('rough_linen-nor', False)
    w = bilinear(weave, ang * R / 0.9, h / 0.9) * 2 - 1
    col = paper * (0.04 + 1.05 * facing ** 2.4)[..., None] * (1 + 0.8 * (w[..., 0] + w[..., 1]))[..., None]
    rib = np.exp(-((((h + 0.04) / 0.19) % 1 - 0.5) / 0.07) ** 2)
    seam = np.exp(-((((ang / 0.42) % 1) - 0.5) / 0.012) ** 2)
    col = col * (1 - 0.62 * rib)[..., None] * (1 - 0.45 * seam)[..., None]
    col = col * (0.25 + 1.3 * fbm(ang * 17, h * 1.7, 5))[..., None] * (0.55 + 0.85 * fbm(ang * 3.1 + 4, h * 3))[..., None]   # stains and runs
    for ca, ch, size in [(-0.29, 0.36, 0.05), (0.42, 0.5, 0.032)]:                              # small tears, showing the flame
        r_ = np.sqrt(((ang - ca) * R) ** 2 + ((h - ch) * 1.7) ** 2) + (fbm(ang * 40, h * 25) - 0.5) * size * 1.6
        col = col + smooth(size, size * 0.6, r_)[..., None] * np.array([0.75, 0.3, 0.05])
        col = col * (1 - 0.8 * (smooth(size * 1.55, size, r_) * (1 - smooth(size, size * 0.8, r_)))[..., None])
    col = col + (smooth(0.55, 1.1, -np.sin(ang)))[..., None] * np.array([0.01, 0.035, 0.05])                                # moon on the far curve
    if flash:
        col = col * 1.15 + np.array([0.06, 0.09, 0.12])
    where = np.zeros(sx.shape, bool)
    where[todo] = on
    out[where], alpha[where] = col, 1

    # two iron eyes where the ropes are tied
    img = out
    def ring(X0, D0):
        cx, cy = 450 + X0 * F / D0, HOR + F * CAM / D0
        rx, ry = 0.17 * F / D0, 0.17 * F / D0 * 0.45
        d_ = np.sqrt(((sx - cx) / rx) ** 2 + ((sy - cy) / ry) ** 2)
        m = np.exp(-((d_ - 0.85) / 0.16) ** 2)
        shadow = np.exp(-((d_) / 1.3) ** 4) * 0.5
        lit = np.where(sy < cy, 1.0, 0.45)[..., None] * np.array([0.05, 0.085, 0.1]) * (6 if flash else 1)
        return m, shadow, lit
    for X0, D0 in [(-1.3, 8.9), (1.42, 8.75)]:
        m, shadow, lit = ring(X0, D0)
        img = img * (1 - shadow * (alpha > 0))[..., None]
        img = img * (1 - np.clip(m * 1.4, 0, 1))[..., None] + lit * np.clip(m * 1.4, 0, 1)[..., None]
    # down to screen size, smoothing the edges
    small_a = alpha.reshape(hh, S, W, S).mean((1, 3))
    small = (img * alpha[..., None]).reshape(hh, S, W, S, 3).mean((1, 3)) / np.maximum(small_a, 1e-4)[..., None]
    if not flash:
        m = (wet_mask.reshape(hh, S, W, S).mean((1, 3)) * 255).astype(np.uint8)
        rgba = np.zeros((hh, W, 4), np.uint8)
        rgba[..., :3] = 255
        rgba[..., 3] = m
        Image.fromarray(rgba, 'RGBA').save(f'{OUT}/puddles.webp', quality=60, method=6, alpha_quality=80)
    return small, small_a

# ---------------------------------------------------------------- moon, lanterns, a cloud
def moon():
    n = 360
    y, x = np.mgrid[0:n, 0:n].astype(float)
    r = 118
    dx, dy = (x - n / 2) / r, (y - n / 2) / r
    d = np.sqrt(dx ** 2 + dy ** 2)
    disc = smooth(1.012, 0.988, d)
    z = np.sqrt(np.clip(1 - d ** 2, 0, 1))
    face = 0.55 + 0.45 * z ** 0.5
    seas = smooth(0.45, 0.62, fbm(dx * 2.3 + 8, dy * 2.3 + 1, 5))
    face *= 1 - 0.42 * seas
    face *= 0.86 + 0.3 * fbm(dx * 11, dy * 11, 4)
    for _ in range(80):
        cx, cy, cr = rng.uniform(-0.9, 0.9), rng.uniform(-0.9, 0.9), rng.uniform(0.012, 0.085) * (1 + (rng.random() < 0.06))
        q = np.sqrt((dx - cx) ** 2 + (dy - cy) ** 2) / cr
        face = face * (1 - 0.16 * np.exp(-(q / 0.75) ** 4)) + 0.14 * np.exp(-((q - 1) / 0.22) ** 2) * np.where((dx - cx) + (dy - cy) < 0, 1, -0.6)
    col = (face ** 1.6)[..., None] * srgb(['d9d6c2'])[0] * 0.55
    halo = np.exp(-np.clip(d - 1, 0, None) * 3.4) * 0.34 * smooth(1.5, 1.38, d)
    alpha = np.clip(disc + halo * (1 - disc), 0, 1)
    col = col * disc[..., None] + srgb(['9fc6c2'])[0] * 0.3 * (1 - disc[..., None])
    save('moon.webp', col, alpha, 86)

def lantern(name, colours, metal, glow):
    k = 8                                                 # pixels per unit of the flight's lantern drawing
    cw, ch = 66, 84
    y, x = np.mgrid[0:ch * k, 0:cw * k].astype(float)
    ux, uy = x / k - cw / 2, y / k - 34                    # the flight's own coordinates
    def curve(p0, p1, p2, p3):
        t = np.linspace(0, 1, 40)[:, None]
        return (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3
    pt = lambda a, b: np.array([a, b], float)
    body = np.concatenate([curve(pt(-9, -20), pt(-27, -15), pt(-27, 15), pt(-9, 20)), curve(pt(9, 20), pt(27, 15), pt(27, -15), pt(9, -20))])
    mask_im = Image.new('L', (cw * k, ch * k), 0)
    ImageDraw.Draw(mask_im).polygon([((p[0] + cw / 2) * k, (p[1] + 34) * k) for p in body], fill=255)
    inside = np.asarray(mask_im, float) / 255
    half = np.interp(uy, body[:40, 1], -body[:40, 0])
    nx = np.clip(ux / np.maximum(half, 1), -1, 1)
    facing = np.sqrt(1 - nx ** 2)
    paper = ramp(uy, [-20, 0, 20], srgb(colours))
    weave = bilinear(photo('rough_linen-nor', False), np.arcsin(nx) * 1.4, uy / 22) * 2 - 1
    col = paper * (0.24 + 0.82 * facing ** 1.4)[..., None] * (1 + 0.6 * (weave[..., 0] + weave[..., 1]))[..., None]
    for ry, half_w in [(-12, 0), (-4, 0), (4, 0), (12, 0)]:
        line = np.exp(-((uy - (ry + 2.6 * facing)) / 0.55) ** 2)
        col = col * (1 - 0.5 * line)[..., None]
    col = col * (0.35 + 1.1 * fbm(ux / 3.2 + len(name), uy / 14, 5))[..., None] * (0.62 if glow else 0.5)
    if glow:
        core = np.exp(-(ux / 9) ** 2 - ((uy - 3) / 11) ** 2)
        col = col + core[..., None] * np.array([1.1, 0.55, 0.14])
    col = col + (np.exp(-((nx + 0.62) / 0.09) ** 2) * facing * (1 - (uy / 22) ** 2).clip(0, 1))[..., None] * np.array([0.12, 0.2, 0.24])   # wet shine
    alpha = inside.copy()
    iron = bilinear(photo('rusty_metal_02-col'), ux / 30, uy / 30)
    def plate(x0, y0, x1, y1, r=2.5):
        qx = np.abs(ux - (x0 + x1) / 2) - (x1 - x0) / 2 + r
        qy = np.abs(uy - (y0 + y1) / 2) - (y1 - y0) / 2 + r
        sd = np.sqrt(np.clip(qx, 0, None) ** 2 + np.clip(qy, 0, None) ** 2) + np.minimum(np.maximum(qx, qy), 0) - r
        return smooth(0.12, -0.12, sd)
    cap_col = (iron * 0.22 + srgb([metal])[0] * 0.2) * (0.25 + 0.75 * np.sqrt(np.clip(1 - (ux / 11) ** 2, 0, 1)))[..., None]
    cap_col = cap_col + np.exp(-((ux + 6) / 1.1) ** 2)[..., None] * np.array([0.08, 0.14, 0.17])
    for m in (plate(-10, -25, 10, -18), plate(-9, 18, 9, 24)):
        col = col * (1 - m[..., None]) + cap_col * m[..., None]
        alpha = np.maximum(alpha, m)
    hook = smooth(1.5, 1.0, np.abs(np.sqrt(ux ** 2 + (uy + 25) ** 2) - 7)) * (uy <= -24)
    col = col * (1 - hook[..., None]) + cap_col * hook[..., None]
    alpha = np.maximum(alpha, hook)
    for q, sway, length in [(-4, -1.2, 30), (0, 0.4, 33), (4, 1.4, 29)]:
        cx = q + sway * np.clip((uy - 24) / (length - 24 + 8), 0, 1) ** 2
        thread = smooth(1.0, 0.55, np.abs(ux - cx)) * (uy >= 23.6) * (uy <= length + 8)
        tc = srgb([colours[1]])[0] * (0.55 if glow else 0.4)
        col = col * (1 - thread[..., None]) + tc * thread[..., None]
        alpha = np.maximum(alpha, thread)
    small = lambda a: np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((cw * 4, ch * 4), Image.LANCZOS), float) / 255
    rgb = np.stack([small(col[..., i] * alpha) for i in range(3)], -1)
    al = small(alpha)
    save(f'{name}.webp', rgb / np.maximum(al, 1e-3)[..., None], al, 88)

def cloud():
    y, x = np.mgrid[0:340, 0:720].astype(float)
    dx, dy = (x - 360) / 330, (y - 180) / 130
    body = 1 - np.sqrt(dx ** 2 + dy ** 2) + (fbm(x / 90, y / 70, 5) - 0.5) * 1.5 - np.clip(dy, 0, None) * 0.35
    alpha = smooth(0.02, 0.6, body) * 0.95
    lit = smooth(-0.9, 0.5, -dy + (fbm(x / 60 + 3, y / 50, 4) - 0.5) * 1.6)
    col = ramp(lit, [0, 0.5, 1], srgb(['050d11', '14303a', '3d666c']))
    save('cloud.webp', col, alpha, 80)

os.makedirs(OUT, exist_ok=True)
S = sky()
save('sky.jpg', S, q=80)
forest_top = forest()
for flash, name in ((False, 'deck.webp'), (True, 'deck-flash.webp')):
    col, al = deck(S, flash)
    save(name, col, al, 84)
moon()
lantern('lantern-lit', ['f2643f', 'ffb35c', 'f47a48'], '7a2c1b', True)
lantern('lantern-dim', ['94b0a2', '6a8d84', '46665f'], '6e5a34', False)
cloud()

# one still to look at
still = Image.new('RGBA', (W, H))
still.paste(Image.open(f'{OUT}/sky.jpg'), (0, 0))
m = Image.open(f'{OUT}/moon.webp').convert('RGBA'); still.alpha_composite(m, (440, 140))
still.alpha_composite(Image.open(f'{OUT}/forest.webp').convert('RGBA'), (0, forest_top))
still.alpha_composite(Image.open(f'{OUT}/deck.webp').convert('RGBA'), (0, DECK_Y0))
for (lx, ly, ld), name in zip(LAMPS, ['lantern-lit', 'lantern-dim']):
    im = Image.open(f'{OUT}/{name}.webp').convert('RGBA')
    s = F / ld * 1.25 / 84 / 4 * 1.0
    im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)
    cx, cy = 450 + lx * F / ld, HOR - (ly - CAM) * F / ld
    still.alpha_composite(im, (int(cx - im.width / 2), int(cy - im.height * 0.4)))
still.convert('RGB').save(f'{OUT}/../dist-still.jpg', quality=90)
