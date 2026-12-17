"""Pack a folder of per-part OBJ files into one gzip binary.

Layout (before gzip): u32 header length, JSON header {part: [vertices, triangles]} padded to 4 bytes,
then per part float32 positions and indices (uint16 when the part has under 65536 vertices, else uint32).
Parts named after --plain (comma-separated) are swapped for a smooth disc that fills the same box,
which drops brand logos modelled into buttons (the PS and Xbox buttons) without moving anything.
Usage: python3 tools/pack_obj.py <folder> <out.bin> [--plain Special]
"""
import gzip
import json
import math
import os
import struct
import sys

folder, out = sys.argv[1], sys.argv[2]
plain = set(sys.argv[sys.argv.index('--plain') + 1].split(',')) if '--plain' in sys.argv else set()


def disc(verts, segs=48):
    """Flat cylinder in the part's bounding box: axis along its thinnest side, round in the other two."""
    lo = [min(v[k] for v in verts) for k in range(3)]
    hi = [max(v[k] for v in verts) for k in range(3)]
    ext = [hi[k] - lo[k] for k in range(3)]
    ax = ext.index(min(ext))
    u, w = [k for k in range(3) if k != ax]
    c = [(lo[k] + hi[k]) / 2 for k in range(3)]
    r = min(ext[u], ext[w]) / 2
    out = []
    for side in (lo[ax], hi[ax]):
        ring = []
        for i in range(segs):
            p = list(c)
            p[ax] = side
            p[u] += r * math.cos(2 * math.pi * i / segs)
            p[w] += r * math.sin(2 * math.pi * i / segs)
            ring.append(tuple(p))
        cen = list(c)
        cen[ax] = side
        out.append((ring, tuple(cen)))
    vs = out[0][0] + out[1][0] + [out[0][1], out[1][1]]
    fs, b, t = [], 2 * segs, 2 * segs + 1
    for i in range(segs):
        j = (i + 1) % segs
        fs += [b, j, i, t, segs + i, segs + j, i, j, segs + j, i, segs + j, segs + i]
    return vs, fs


parts = {}
for fn in sorted(os.listdir(folder)):
    if not fn.endswith('.obj'):
        continue
    verts, faces = [], []
    for line in open(os.path.join(folder, fn), errors='ignore'):
        if line.startswith('v '):
            verts.append(tuple(float(x) for x in line.split()[1:4]))
        elif line.startswith('f '):
            idx = [int(t.split('/')[0]) for t in line.split()[1:]]
            idx = [i - 1 if i > 0 else len(verts) + i for i in idx]
            for k in range(1, len(idx) - 1):
                faces.extend((idx[0], idx[k], idx[k + 1]))
    if not faces:
        continue
    if fn[:-4] in plain:
        verts, faces = disc(verts)
    wide = len(verts) > 65535
    pos = struct.pack('<%df' % (len(verts) * 3), *[c for v in verts for c in v])
    ind = struct.pack('<%d%s' % (len(faces), 'I' if wide else 'H'), *faces)
    ind += b'\0' * (-len(ind) % 4)
    parts[fn[:-4]] = (len(verts), len(faces) // 3, pos + ind)
head = json.dumps({k: [v, n] for k, (v, n, _) in parts.items()}, separators=(',', ':')).encode()
head += b' ' * (-len(head) % 4)
raw = struct.pack('<I', len(head)) + head + b''.join(b for _, _, b in parts.values())
blob = gzip.compress(raw, 9, mtime=0)
open(out, 'wb').write(blob)
print(out, len(parts), 'parts', sum(n for _, n, _ in parts.values()), 'tris', len(blob) // 1024, 'KB')
