"""Stage 2 of region_pack.py: mosaic, colour match and tiles. Same arguments, plus a land outline GeoJSON."""
import sys, os, json, math, struct, glob, threading
import numpy as np, cv2
from rasterio.features import rasterize
from concurrent.futures import ThreadPoolExecutor
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.transform import Affine, from_bounds
NAME, W, S, E, N = sys.argv[1], *map(float, sys.argv[2:6]); OUT, WORK, BASE = sys.argv[6:9]
Z, T = 9, 512; w = 512 * 2 ** Z; C = 20037508.342789244
mx = lambda lon: (lon + 180) / 360 * w
my = lambda lat: (.5 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / 2 / math.pi) * w
q = T * 8                                       # whole zoom-6 tiles, so every level lines up
x0, x1 = int(mx(W) // q) * q, int(-(-mx(E) // q)) * q; y0, y1 = int(my(N) // q) * q, int(-(-my(S) // q)) * q
H_, W_ = y1 - y0, x1 - x0; px = 2 * C / w; tr = from_bounds(-C + x0 * px, C - y1 * px, -C + x1 * px, C - y0 * px, W_, H_); print(W_, H_, flush=True)
def tile(z, x, y):
    f = f'{BASE}/satellite/{x >> (z - 2)}_{y >> (z - 2)}.bin'; b = open(f, 'rb').read(); n = struct.unpack('<I', b[:4])[0]; o, l = json.loads(b[4:4 + n])[f'{z}/{x}/{y}']; return cv2.imdecode(np.frombuffer(b[4 + n + o:4 + n + o + l], np.uint8), 1)
s = 16; bx0, bx1, by0, by1 = x0 // s, x1 // s, y0 // s, y1 // s; tx0, tx1, ty0, ty1 = bx0 // 512, (bx1 - 1) // 512, by0 // 512, (by1 - 1) // 512
base = np.concatenate([np.concatenate([tile(5, x, y) for x in range(tx0, tx1 + 1)], 1) for y in range(ty0, ty1 + 1)], 0)[by0 - ty0 * 512:by1 - ty0 * 512, bx0 - tx0 * 512:bx1 - tx0 * 512]
bf = base.astype(np.float32); bl = lambda a, z: cv2.GaussianBlur(a, (0, 0), z)
wet = lambda a: (a[..., 0] > a[..., 2] * 1.12) & (a[..., 2] < 70)
# land mask from Natural Earth, a little wider than the coast
merc = lambda ring: [((lo * C / 180), math.log(math.tan(math.pi / 4 + math.radians(max(-85, min(85, la))) / 2)) * C / math.pi) for lo, la in ring]
shapes = []
for ft in json.load(open(sys.argv[9]))['geometries' if 'geometries' in open(sys.argv[9]).read(200) else 'features']:
    g = ft.get('geometry', ft); shapes += [{'type': 'Polygon', 'coordinates': [merc(r) for r in p]} for p in ([g['coordinates']] if g['type'] == 'Polygon' else g['coordinates'])]
land = rasterize(shapes, (H_, W_), transform=tr, all_touched=True, dtype='uint8')
near_land = cv2.dilate(land, np.ones((9, 9), np.uint8))
num = np.zeros((H_, W_, 3), np.float32); den = np.zeros((H_, W_), np.float32); lock = threading.Lock(); bland = cv2.resize(land.astype(np.float32), (W_ // s, H_ // s), interpolation=cv2.INTER_AREA)
def warp(f):
    d = np.load(f); t = Affine(*d['tr'])
    for i, a in enumerate(d['img']):
        h, ww = a.shape[1:]; b = transform_bounds(str(d['crs']), 'EPSG:3857', t.c, t.f + t.e * h, t.c + t.a * ww, t.f, densify_pts=21)
        f16 = lambda v: int(v // s) * s
        c0 = max(0, f16((b[0] + C) / px - x0)); c1 = min(W_, f16((b[2] + C) / px - x0) + s); r0 = max(0, f16((C - b[3]) / px - y0)); r1 = min(H_, f16((C - b[1]) / px - y0) + s)
        if c1 <= c0 or r1 <= r0: return
        o = np.zeros((3, r1 - r0, c1 - c0), np.uint8); reproject(a, o, src_transform=t, src_crs=str(d['crs']), dst_transform=tr * Affine.translation(c0, r0), dst_crs='EPSG:3857', src_nodata=0, dst_nodata=0, resampling=Resampling.cubic)
        o = o.transpose(1, 2, 0)[..., ::-1].astype(np.float32); ok = cv2.erode((o.max(2) > 0).astype(np.uint8), np.ones((5, 5), np.uint8))
        ok = np.pad(ok[1:-1, 1:-1], 1); dist = cv2.distanceTransform(ok, cv2.DIST_L2, 3)
        # colour: bring this scene to the built-in map before mixing it with its neighbours
        sz = ((c1 - c0) // s, (r1 - r0) // s); sm = cv2.resize(o, sz, interpolation=cv2.INTER_AREA); full = cv2.resize(ok.astype(np.float32), sz, interpolation=cv2.INTER_AREA) > .98; B_ = bf[r0 // s:r1 // s, c0 // s:c1 // s]
        k = (full & (bland[r0 // s:r1 // s, c0 // s:c1 // s] > .95) & ~wet(sm) & ~wet(B_)).astype(np.float32)
        if k.sum() > 30:
            g = bl(k, 6) + 1e-3; ra = np.dstack([(bl(B_[..., q_] * k, 6) / g + 4) / (bl(sm[..., q_] * k, 6) / g + 4) for q_ in range(3)]); m_ = k > 0; fa = np.array([np.median(B_[..., q_][m_]) / max(1, np.median(sm[..., q_][m_])) for q_ in range(3)], np.float32)
            cf_ = np.clip(g * 3, 0, 1)[..., None]; ra = np.clip(ra * cf_ + fa * (1 - cf_), .4, 2.2) ** .92
        else: ra = np.full((*k.shape, 3), .75, np.float32)
        ra = cv2.resize(ra, (c1 - c0, r1 - r0), interpolation=cv2.INTER_LINEAR); sea = cv2.resize(B_, (c1 - c0, r1 - r0), interpolation=cv2.INTER_LINEAR)
        wt = bl(((land[r0:r1, c0:c1] == 0) | (wet(o) & (bl(o, 2)[..., 2] < 62))).astype(np.float32), 1.1)[..., None]
        v = np.clip(o * ra, 0, 255); lum = v.mean(2, keepdims=True); v = lum + (v - lum) * 1.06; dark = np.minimum(sea, np.array([106, 61, 22], np.float32)); v = v * (1 - wt) + (dark * .9 + np.minimum(o, 90) * .1) * wt
        we = np.clip(dist / 90, 0, 1) ** 2 * (1 if i == 0 else .02 / i)
        with lock: num[r0:r1, c0:c1] += v * we[..., None]; den[r0:r1, c0:c1] += we
with ThreadPoolExecutor(4) as ex: list(ex.map(warp, sorted(glob.glob(f'{WORK}/*.npz'))))
print('mosaic', flush=True)
yy, xx = np.mgrid[0:H_ // s, 0:W_ // s]; ed = lambda a, lo, hi: np.clip(np.minimum(a - lo, hi - a) / (.35 * w / 360 / s), 0, 1)
al = np.minimum(ed(xx, mx(W) / s - x0 / s, mx(E) / s - x0 / s), ed(yy, my(N) / s - y0 / s, my(S) / s - y0 / s)).astype(np.float32); al = cv2.resize(al, (W_, H_), interpolation=cv2.INTER_LINEAR)
al *= np.clip(cv2.blur((den > 1e-7).astype(np.float32), (25, 25)) * 2 - 1, 0, 1) * cv2.GaussianBlur(near_land.astype(np.float32), (0, 0), 2.5)
out = np.zeros((H_, W_, 4), np.uint8)
for r in range(0, H_, 1024): out[r:r + 1024, :, :3] = np.clip(num[r:r + 1024] / np.maximum(den[r:r + 1024], 1e-9)[..., None], 0, 255); out[r:r + 1024, :, 3] = al[r:r + 1024] * 255
print('colour', flush=True); lk = out[..., :3] * (out[..., 3:] > 127); cv2.imwrite(f'{WORK}/look.jpg', cv2.resize(lk, None, fx=.16, fy=.16, interpolation=cv2.INTER_AREA)); cv2.imwrite(f'{WORK}/crop.jpg', out[int(my(31.4)) - y0:, int(mx(-10)) - x0:, :3][:900, :1500])
enc = lambda a: cv2.imencode('.webp', a, [cv2.IMWRITE_WEBP_QUALITY, 74])[1].tobytes(); files = {}; img = out
for z in range(Z, 5, -1):
    for ty in range(img.shape[0] // T):
        for tx in range(img.shape[1] // T):
            t = img[ty * T:ty * T + T, tx * T:tx * T + T]
            if t[..., 3].max() == 0: continue
            X, Y = (x0 >> (Z - z)) // T + tx, (y0 >> (Z - z)) // T + ty; files.setdefault(f'{X >> (z - 6)}_{Y >> (z - 6)}', []).append((f'{z}/{X}/{Y}', t))
    img = cv2.resize(img, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)
d = f'{OUT}/region-{NAME}'; os.makedirs(d, exist_ok=True)
def write(kv):
    k, ts = kv; bl_ = {n: enc(t) for n, t in ts}; h, o = {}, 0
    for n, b in bl_.items(): h[n] = [o, len(b)]; o += len(b)
    j = json.dumps(h, separators=(',', ':')).encode(); open(f'{d}/{k}.bin', 'wb').write(struct.pack('<I', len(j)) + j + b''.join(bl_.values()))
with ThreadPoolExecutor(4) as ex: list(ex.map(write, files.items()))
json.dump({'name': NAME, 'bounds': [W, S, E, N], 'minzoom': 6, 'maxzoom': Z, 'files': sorted(files)}, open(f'{d}/index.json', 'w')); print('tiles', sum(len(v) for v in files.values()), flush=True)
