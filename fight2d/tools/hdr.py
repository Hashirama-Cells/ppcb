"""Read a Radiance .hdr sky (RGBE) into floats."""
import numpy as np

def read_hdr(path):
    with open(path, 'rb') as f:
        while f.readline().strip():
            pass
        res = f.readline().split()
        h, w = int(res[1]), int(res[3])
        data = f.read()
    out = np.zeros((h, w, 4), np.uint8)
    p = 0
    for y in range(h):
        assert data[p] == 2 and data[p + 1] == 2, 'unexpected scanline format'
        p += 4
        for c in range(4):
            x = 0
            while x < w:
                n = data[p]
                p += 1
                if n > 128:
                    n -= 128
                    out[y, x:x + n, c] = data[p]
                    p += 1
                else:
                    out[y, x:x + n, c] = np.frombuffer(data, np.uint8, n, p)
                    p += n
                x += n
    e = out[..., 3].astype(np.int32)
    return out[..., :3] * np.where(e > 0, np.ldexp(1.0, e - 136), 0)[..., None]
