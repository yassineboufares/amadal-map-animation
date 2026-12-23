"""Re-bakes the small night-lights set, and the smooth ground-height map the camera rides on."""
import sys, runpy, numpy as np, cv2
m = runpy.run_path(__file__.replace('pack_small', 'pack_rasters'))
G, OUT = m['G'], sys.argv[6]
n = cv2.imread(sys.argv[5]).astype(np.float32); s = n[..., 2] * .6 + n[..., 1] * .4
g0 = (np.clip((s - 34) / 80, 0, 1) ** .75 * 255).astype(np.uint8)
parts = {}
for by in range(4):
    for bx in range(4):
        mx, my, _ = m['merc_maps'](4096, bx, by, 1024, 4096, 2048)
        g = m['sample'](g0, mx, my, cv2.INTER_LINEAR)
        parts[(bx, by)] = m['pyramid'](np.dstack([np.full_like(g, 120), np.full_like(g, 200), np.full_like(g, 255), g]), bx, by, 3, 512, m['webp'](70), f'{OUT}/night')
m['root'](parts, 512, m['webp'](70), f'{OUT}/night')
# ground height: 2048 px mercator, blurred, land only, 0..255 = 0..7650 m
rows = []
for y in range(64):
    r = []
    for x in range(64):
        a = cv2.resize(cv2.imread(f'{m["DEM"]}/{x}_{y}.png').astype(np.float32), (256, 256))
        r.append(cv2.resize(np.maximum(0, a[..., 2] * 256 + a[..., 1] - 32768), (32, 32), interpolation=cv2.INTER_AREA))
    rows.append(np.concatenate(r, 1))
e = cv2.GaussianBlur(np.concatenate(rows, 0), (0, 0), 1.6)
cv2.imwrite(f'{OUT}/ground.png', np.clip(e / 30, 0, 255).astype(np.uint8))
