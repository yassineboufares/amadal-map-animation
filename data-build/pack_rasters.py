"""Bakes the offline world pack: satellite, terrain, elevation, clouds and night lights.

Inputs (downloaded separately, see DATA.md):
  bmng.jpg        NASA Blue Marble, 5400x2700
  NE2 .tif        Natural Earth II with relief and water, 21600x10800
  dem6/x_y.png    Terrain Tiles (terrarium encoding) at zoom 6
Output: public/pack/<set>/{root,z2 chunks}.bin
Each .bin is: uint32 header length, JSON {"z/x/y":[offset,length]}, tile bytes.
"""
import sys, os, json, struct, math
from concurrent.futures import ProcessPoolExecutor
import numpy as np, cv2
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
cv2.setNumThreads(1)
BM, NE2, DEM, CLOUDS, NIGHT, OUT = sys.argv[1:7]
N = 4                      # work in N x N blocks, one per zoom-2 tile

def merc_maps(world, bx, by, size, src_w, src_h, pad=0):
    x = (np.arange(-pad, size + pad) + .5 + bx * size) / world
    y = (np.arange(-pad, size + pad) + .5 + by * size) / world
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * y))))
    mx = np.broadcast_to((x * src_w - .5).astype(np.float32), (len(y), len(x)))
    my = np.broadcast_to(((90 - lat) / 180 * src_h - .5).astype(np.float32)[:, None], (len(y), len(x)))
    return mx.copy(), my.copy(), lat

def sample(img, mx, my, interp=cv2.INTER_CUBIC):
    # cv2.remap needs sources under 32767 px; crop to the rows and columns in use
    y0 = max(0, int(my.min()) - 4); y1 = min(img.shape[0], int(my.max()) + 6)
    return cv2.remap(np.ascontiguousarray(img[y0:y1]), mx, my - y0, interp, borderMode=cv2.BORDER_REPLICATE)

def dem_block(bx, by, pad=8):
    size = 4096
    out = np.zeros((size + 2 * 256, size + 2 * 256), np.float32)
    for ty in range(-1, 17):
        for tx in range(-1, 17):
            X = (bx * 16 + tx) % 64; Y = min(63, max(0, by * 16 + ty))
            a = cv2.imread(f'{DEM}/{X}_{Y}.png')          # BGR
            e = a[..., 2].astype(np.float32) * 256 + a[..., 1] + a[..., 0] / 256.0 - 32768
            out[(ty + 1) * 256:(ty + 2) * 256, (tx + 1) * 256:(tx + 2) * 256] = e
    c = 256 - pad
    return out[c:-c, c:-c]

def shade(e, lat, exag):
    """Hillshade from the north-west, 0.5 = flat."""
    px = 40075016.7 / 16384 * np.cos(np.radians(lat))[:, None].astype(np.float32)
    gy, gx = np.gradient(e); gx = gx / px * exag; gy = gy / px * exag
    n = np.sqrt(gx * gx + gy * gy + 1)
    az, alt = math.radians(315), math.radians(42)
    lx, ly, lz = math.sin(az) * math.cos(alt), -math.cos(az) * math.cos(alt), math.sin(alt)
    return np.clip((-gx * lx - gy * ly + lz) / n, 0, 1) / lz * .5

def pyramid(block, bx, by, zmax, tile, enc, rootdir, down=None):
    """Cuts one block into tiles for z3..zmax and returns its zoom-2 image."""
    down = down or (lambda a: cv2.resize(a, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA))
    blobs, img = {}, block
    for z in range(zmax, 2, -1):
        n = 2 ** (z - 2)
        for ty in range(n):
            for tx in range(n):
                blobs[f'{z}/{bx * n + tx}/{by * n + ty}'] = enc(img[ty * tile:(ty + 1) * tile, tx * tile:(tx + 1) * tile])
        img = down(img)
    write(f'{rootdir}/{bx}_{by}.bin', blobs)
    return img

def write(path, blobs):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    head, off = {}, 0
    for k, b in blobs.items(): head[k] = [off, len(b)]; off += len(b)
    h = json.dumps(head, separators=(',', ':')).encode()
    with open(path, 'wb') as f: f.write(struct.pack('<I', len(h)) + h + b''.join(blobs.values()))

def root(parts, tile, enc, rootdir, down=None):
    down = down or (lambda a: cv2.resize(a, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA))
    img = np.concatenate([np.concatenate([parts[(x, y)] for x in range(N)], 1) for y in range(N)], 0)
    blobs = {}
    for z in (2, 1, 0):
        for y in range(2 ** z):
            for x in range(2 ** z):
                blobs[f'{z}/{x}/{y}'] = enc(img[y * tile:(y + 1) * tile, x * tile:(x + 1) * tile])
        img = down(img)
    write(f'{rootdir}/root.bin', blobs)

def webp(q): return lambda a: cv2.imencode('.webp', a, [cv2.IMWRITE_WEBP_QUALITY, q])[1].tobytes()

# elevation: land to 10 m steps, sea to 100 m steps, terrarium encoding, lossless
def enc_dem(e):
    q = np.where(e > 0, np.round(e / 10) * 10, np.round(e / 100) * 100) + 32768
    q = q.astype(np.int32)
    a = np.dstack([np.zeros_like(q), q & 255, q >> 8]).astype(np.uint8)
    return cv2.imencode('.webp', a, [cv2.IMWRITE_WEBP_QUALITY, 101])[1].tobytes()

def job(b):
    bx, by = b
    res = {}
    pad = 8
    e = dem_block(bx, by, pad)
    mx, my, lat = merc_maps(16384, bx, by, 4096, 5400, 2700, pad)
    bm = sample(G['bm'], mx, my).astype(np.float32) / 255
    # the source photo is about 7 km a pixel: add the ridges and valleys back from elevation
    hs = shade(e, lat, 2.6)
    detail = hs - cv2.GaussianBlur(hs, (0, 0), 7)
    wide = hs - .5
    land = cv2.GaussianBlur((e > 0).astype(np.float32), (0, 0), .8)
    k = (1 + (detail * 1.15 + wide * .35) * land)[..., None]
    img = bm * k
    # ocean: deep blue with a hint of the sea floor
    depth = np.clip(-e / 6000, 0, 1)
    sea = np.dstack([.30 - .16 * depth, .17 - .105 * depth, .062 - .045 * depth]) * (1 + (shade(e, lat, 1.6) - .5) * .5)[..., None]
    ice = (bm.min(2) > .5).astype(np.float32); ice = cv2.GaussianBlur(ice, (0, 0), 2)
    w = ((1 - land) * (1 - ice))[..., None]
    img = img * (1 - w) + sea * w
    img = np.clip(img, 0, 1) ** .93
    img = (img[pad:-pad, pad:-pad] * 255 + .5).astype(np.uint8)
    res['sat'] = pyramid(img, bx, by, 5, 512, webp(72), f'{OUT}/satellite')
    # natural-colour relief
    mx, my, _ = merc_maps(8192, bx, by, 2048, 10800, 5400)
    ne = sample(G['ne'], mx, my, cv2.INTER_LINEAR)
    res['ter'] = pyramid(ne, bx, by, 4, 512, webp(78), f'{OUT}/terrain')
    d = cv2.resize(e[pad:-pad, pad:-pad], None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)
    res['dem'] = pyramid(d, bx, by, 5, 256, enc_dem, f'{OUT}/elevation')
    # clouds and night lights keep their detail in the alpha channel
    mx, my, _ = merc_maps(4096, bx, by, 1024, 4096, 2048)
    c = sample(G['cl'], mx, my, cv2.INTER_LINEAR)
    res['cl'] = pyramid(np.dstack([np.full_like(c, 255)] * 3 + [c]), bx, by, 3, 512, webp(60), f'{OUT}/clouds')
    g = sample(G['ni'], mx, my, cv2.INTER_LINEAR)
    res['ni'] = pyramid(np.dstack([np.full_like(g, 120), np.full_like(g, 200), np.full_like(g, 255), g]), bx, by, 3, 512, webp(60), f'{OUT}/night')
    return b, res

G = {}
def load():
    G['bm'] = cv2.imread(BM)
    # soften 21600 px to 10800 so bilinear sampling at 8192 does not shimmer
    ne = np.asarray(Image.open(NE2).convert('RGB'))[..., ::-1]
    G['ne'] = cv2.resize(ne, (10800, 5400), interpolation=cv2.INTER_AREA)
    c = np.asarray(Image.open(CLOUDS).convert('RGBA')).astype(np.float32)
    a = c[..., 3] if c[..., 3].min() < 250 else c[..., :3].mean(2)
    G['cl'] = np.clip(a, 0, 255).astype(np.uint8)
    n = cv2.imread(NIGHT).astype(np.float32)
    # keep only warm city light: brightness above the blue moonlit ground
    s = n[..., 2] * .6 + n[..., 1] * .4
    G['ni'] = (np.clip((s - 34) / 80, 0, 1) ** .75 * 255).astype(np.uint8)

if __name__ == '__main__':
    load()
    parts = {}
    with ProcessPoolExecutor(3) as ex:         # fork shares the big source images
        for b, r in ex.map(job, [(x, y) for y in range(N) for x in range(N)]):
            for k, v in r.items(): parts.setdefault(k, {})[b] = v
            print(b, flush=True)
    root(parts['sat'], 512, webp(76), f'{OUT}/satellite')
    root(parts['ter'], 512, webp(80), f'{OUT}/terrain')
    root(parts['dem'], 256, enc_dem, f'{OUT}/elevation')
    root(parts['cl'], 512, webp(60), f'{OUT}/clouds')
    root(parts['ni'], 512, webp(60), f'{OUT}/night')
