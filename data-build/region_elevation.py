"""Adds sharp offline elevation (zoom 6 to 9) for a region, from the open AWS Terrain Tiles.
usage: region_elevation.py NAME WEST SOUTH EAST NORTH OUT CACHE"""
import sys, os, json, math, struct, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2
NAME, W, S, E, N = sys.argv[1], *map(float, sys.argv[2:6]); OUT, CACHE = sys.argv[6:8]; os.makedirs(CACHE, exist_ok=True)
Z0, Z1 = 6, 9
def span(z):
    n = 2 ** z; y = lambda la: int((1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n)
    return [(z, x, yy) for x in range(int((W + 180) / 360 * n), int((E + 180) / 360 * n) + 1) for yy in range(y(N), y(S) + 1)]
def tile(t):
    f = f'{CACHE}/{t[0]}_{t[1]}_{t[2]}.png'
    if not os.path.exists(f):
        for i in range(4):
            try: b = urllib.request.urlopen('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png' % t, timeout=20).read(); break
            except Exception as e: err = e
        else: raise err
        open(f, 'wb').write(b)
    a = cv2.imread(f).astype(np.float32); e = a[..., 2] * 256 + a[..., 1] + a[..., 0] / 256 - 32768
    if e.max() <= 0: return t, None                       # open sea: the world pack is enough
    q = (np.where(e > 0, np.round(e / 4) * 4, np.round(e / 100) * 100) + 32768).astype(np.int32)   # 4 m steps, invisible at these scales
    return t, cv2.imencode('.webp', np.dstack([np.zeros_like(q), q & 255, q >> 8]).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 101])[1].tobytes()
files = {}
with ThreadPoolExecutor(24) as ex:
    for (z, x, y), b in ex.map(tile, [t for z in range(Z0, Z1 + 1) for t in span(z)]):
        if b: files.setdefault(f'{x >> (z - 6)}_{y >> (z - 6)}', {})[f'{z}/{x}/{y}'] = b
d = f'{OUT}/region-{NAME}'
for k, ts in files.items():
    h, o = {}, 0
    for n, b in ts.items(): h[n] = [o, len(b)]; o += len(b)
    j = json.dumps(h, separators=(',', ':')).encode(); open(f'{d}/e{k}.bin', 'wb').write(struct.pack('<I', len(j)) + j + b''.join(ts.values()))
i = json.load(open(f'{d}/index.json')); i['elevation'] = Z1; i['elevationFiles'] = sorted(files); json.dump(i, open(f'{d}/index.json', 'w'))
for z in range(Z0, Z1 + 1): print(z, sum(len(b) for ts in files.values() for n, b in ts.items() if n.startswith(f'{z}/')) / 1e6, 'MB')
