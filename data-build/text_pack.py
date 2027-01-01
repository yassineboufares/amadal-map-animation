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
# folders of small files become one text file each, for hosts that limit the number of files
D = sys.argv[1]
for name, d, end in (('flags', 'flags', ('svg', 'json')), ('styles', 'styles', ('webp',)), ('directions', 'directions', ('webp',)), ('previews', 'previews', ('webp',)), ('previews-films', 'previews', ('mp4',))):
    out = {}
    for f in sorted(os.listdir(f'{D}/{d}')):
        if f.rsplit('.', 1)[-1] in end and f != 'sky.webp': out[f] = base64.b64encode(open(f'{D}/{d}/{f}', 'rb').read()).decode(); os.remove(f'{D}/{d}/{f}')
    json.dump(out, open(f'{D}/{name}.json', 'w'), separators=(',', ':'))
