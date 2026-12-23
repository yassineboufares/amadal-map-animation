"""Rewrites the packs of a finished build as JSON text, one file per map column, for hosts that refuse .bin files.
usage: text_pack.py DIST"""
import sys, os, re, json, glob, struct, base64
D = sys.argv[1] + '/pack'
for d in sorted(glob.glob(D + '/*/')):
    out = {}
    for f in sorted(glob.glob(d + '*.bin')):
        b = open(f, 'rb').read(); n = struct.unpack('<I', b[:4])[0]; head = json.loads(b[4:4 + n]); body = b[4 + n:]
        k = re.sub(r'_\d+$', '', os.path.basename(f)[:-4]); h, parts, at = out.setdefault(k, ({}, [], [0]))
        for t, (o, l) in head.items(): h[t] = [o + at[0], l]
        parts.append(body); at[0] += len(body); os.remove(f)
    for k, (h, parts, _) in out.items(): json.dump({'head': h, 'data': base64.b64encode(b''.join(parts)).decode()}, open(f'{d}{k}.json', 'w'), separators=(',', ':'))
