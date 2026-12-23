"""Builds a sharp satellite pack for one region from open Sentinel-2 scenes on AWS (Copernicus data).
usage: region_pack.py NAME WEST SOUTH EAST NORTH OUT WORK BASEPACK
Stage 1 finds the clearest summer scene for every 100 km grid square and reads its small overview.
Stage 2 mosaics them, matches the colour to the built-in satellite map and cuts tiles for zoom 6 to 9."""
import sys, os, json, math, struct, re, urllib.request, concurrent.futures as cf
import numpy as np, cv2, mgrs, rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_bounds
NAME, W, S, E, N = sys.argv[1], *map(float, sys.argv[2:6]); OUT, WORK, BASE = sys.argv[6:9]
B = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com'
def get(u):
    for i in range(4):
        try: return urllib.request.urlopen(u, timeout=20).read()
        except Exception as e: err = e
    raise err
def scene(t):
    f = f'{WORK}/{t}.npz'
    if os.path.exists(f): return t
    z, b, s = re.match(r'(\d+)(\w)(\w\w)', t).groups(); best = []
    for ym in ('2023/7', '2023/8', '2022/7', '2022/8', '2023/6', '2021/7'):
        x = get(f'{B}/?list-type=2&delimiter=/&prefix=sentinel-s2-l2a-cogs/{int(z)}/{b}/{s}/{ym}/').decode()
        for p in re.findall(r'<Prefix>(sentinel-s2-l2a-cogs/[^<]+/S2[^<]+/)</Prefix>', x):
            try: m = json.loads(get(f'{B}/{p}{p.split("/")[-2]}.json'))['properties']
            except Exception: continue
            nod = m.get('s2:nodata_pixel_percentage', 0)
            best.append((m.get('eo:cloud_cover', 100) + 0.6 * nod, p, nod))
        best.sort()
        if best and best[0][0] < 3 and (best[0][2] < .1 or len({round(c[2] / 3) for c in best if c[0] - .6 * c[2] < 6}) > 1): break
    if not best: return f'{t} none'
    # Squares cut by the edge of an orbit need passes from the neighbouring orbit, which often cover only the missing corner.
    nod0 = best[0][2]; order = [best[0]] + sorted((c for c in best[1:] if abs(c[2] - nod0) > 2), key=lambda c: c[0] - .6 * c[2])[:8] + best[1:4]
    imgs, metas, hole = [], [], None
    for _, p, _ in order:
        with rasterio.open(f'/vsicurl/{B}/{p}TCI.tif', overview_level=2) as r: a = r.read(); tr, crs = r.transform, r.crs.to_string()
        empty = a.max(0) == 0
        if hole is not None and (hole & ~empty).sum() < .3 * hole.sum(): continue
        imgs.append(a); metas.append(tr[:6]); hole = empty if hole is None else hole & empty
        if hole.mean() < .001 or len(imgs) == 4: break
    np.savez(f, img=np.stack(imgs), tr=np.array(metas[0]), crs=crs); return f'{t} {best[0][0]:.1f} x{len(imgs)} hole {hole.mean():.3f}'
if __name__ == '__main__':
    os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY='4', CURL_CA_BUNDLE=os.environ.get('SSL_CERT_FILE') or '/etc/ssl/certs/ca-certificates.crt')
    os.makedirs(WORK, exist_ok=True); m = mgrs.MGRS()
    tiles = sorted({m.toMGRS(y, x, MGRSPrecision=0) for x in np.arange(W, E + .01, .2) for y in np.arange(S, N + .01, .2)})
    land = cv2.imread(f'{BASE}/ground.png', 0)
    def has_land(t):
        la, lo = m.toLatLon(t + '5050'); x = int((lo + 180) / 360 * 2048); s = math.sin(math.radians(la)); y = int((.5 - math.log((1 + s) / (1 - s)) / 4 / math.pi) * 2048); return land[y-3:y+4, x-3:x+4].max() > 0
    tiles = [t for t in tiles if has_land(t)]; print(len(tiles), 'squares', flush=True)
    with cf.ThreadPoolExecutor(24) as ex:
        for f in cf.as_completed([ex.submit(scene, t) for t in tiles]):
            try: print(f.result(), flush=True)
            except Exception as e: print('ERR', str(e)[:160], flush=True)
    print('SCENES DONE', flush=True)
