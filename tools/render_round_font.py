"""Original rounded font for the Canais theme: each letter is a few strokes of a round pen,
turned into TrueType outlines (stdlib only).

Regenerates web/fonts/monolith-redonda-500.ttf and -700.ttf. Run from anywhere:
python tools/render_round_font.py
"""
import math, struct
CAP, XH, DESC = 700, 505, -190
def arc(cx, cy, rx, ry, a0, a1, e=2.25):
    """Superellipse arc, angles in degrees, counter-clockwise positive."""
    n = max(4, int(abs(a1 - a0) / 9)); out = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n); c, s = math.cos(a), math.sin(a)
        out.append((cx + rx * math.copysign(abs(c) ** (2 / e), c), cy + ry * math.copysign(abs(s) ** (2 / e), s)))
    return out
def skeleton(ch, h):
    """Returns (strokes, width of the centre line, left space, right space). A stroke is a smooth list of points."""
    b, t, x, d = h, CAP - h, XH - h, DESC + h; m = (b + t) / 2; xm = (b + x) / 2; R = arc
    S, O, D = 72, 48, 18
    def ring(w, y0, y1): return R(w / 2, (y0 + y1) / 2, w / 2, (y1 - y0) / 2, 0, 360)
    def bowl(x0, x1, y0, y1):
        r = min((y1 - y0) / 2, (x1 - x0)); return [(x0, y1)] + R(x1 - r, (y0 + y1) / 2, r, (y1 - y0) / 2, 90, -90) + [(x0, y0)]
    w = 400
    if ch == 'A': k = b + (t - b) * .3; f = .3 * 235; return [[(0, b), (235, t)], [(235, t), (470, b)], [(f, k), (470 - f, k)]], 470, D, D
    if ch == 'B': y = m + 15; return [[(0, b), (0, t)], bowl(0, 345, y, t), bowl(0, 380, b, y)], 380, S, O
    if ch == 'C': return [R(255, m, 255, m - b, 48, 312)], 440, O, 28
    if ch == 'D': return [[(0, b), (0, t)], bowl(0, 450, b, t)], 450, S, O
    if ch == 'E': return [[(340, t), (0, t)], [(0, t), (0, b)], [(0, b), (340, b)], [(0, m), (300, m)]], 340, S, 34
    if ch == 'F': return [[(340, t), (0, t)], [(0, t), (0, b)], [(0, m - 10), (290, m - 10)]], 340, S, 22
    if ch == 'G': return [R(255, m, 255, m - b, 48, 360) , [(510, m), (290, m)]], 510, O, O
    if ch == 'H': return [[(0, b), (0, t)], [(430, b), (430, t)], [(0, m), (430, m)]], 430, S, S
    if ch == 'I': return [[(0, b), (0, t)]], 0, S, S
    if ch == 'J': return [[(290, t)] + R(145, b + 150, 145, 150, 0, -165)], 290, 30, S
    if ch == 'K': return [[(0, b), (0, t)], [(370, t), (0, m - 60)], [(130, m + 25), (385, b)]], 385, S, D
    if ch == 'L': return [[(0, t), (0, b)], [(0, b), (320, b)]], 320, S, 22
    if ch == 'M': return [[(0, b), (0, t)], [(0, t), (265, b + 130)], [(265, b + 130), (530, t)], [(530, t), (530, b)]], 530, S, S
    if ch == 'N': return [[(0, b), (0, t)], [(0, t), (430, b)], [(430, b), (430, t)]], 430, S, S
    if ch == 'O': return [ring(540, b, t)], 540, O, O
    if ch == 'P': return [[(0, b), (0, t)], bowl(0, 375, m - 45, t)], 375, S, 30
    if ch == 'Q': return [ring(540, b, t), [(350, b + 150), (520, b - 15)]], 540, O, O
    if ch == 'R': return [[(0, b), (0, t)], bowl(0, 375, m - 35, t), [(190, m - 35), (385, b)]], 385, S, 24
    if ch == 'S': q = (t - m) / 2; return [R(195, m + q, 180, q, 32, 270) + R(195, m - q, 195, q, 90, -148)[1:]], 390, 40, 40
    if ch == 'T': return [[(0, t), (440, t)], [(220, t), (220, b)]], 440, 22, 22
    if ch == 'U': return [[(0, t)] + R(215, b + 215, 215, 215, 180, 360) + [(430, t)]], 430, S, S
    if ch == 'V': return [[(0, t), (225, b)], [(225, b), (450, t)]], 450, D, D
    if ch == 'W': return [[(0, t), (170, b)], [(170, b), (340, t)], [(340, t), (510, b)], [(510, b), (680, t)]], 680, D, D
    if ch == 'X': return [[(0, t), (420, b)], [(420, t), (0, b)]], 420, D, D
    if ch == 'Y': return [[(0, t), (215, m - 20)], [(430, t), (215, m - 20)], [(215, m - 20), (215, b)]], 430, D, D
    if ch == 'Z': return [[(0, t), (390, t)], [(390, t), (0, b)], [(0, b), (390, b)]], 390, 34, 34
    if ch == 'a': return [ring(w, b, x), [(w, b), (w, x)]], w, O, S - 8
    if ch == 'b': return [ring(w, b, x), [(0, b), (0, t)]], w, S - 8, O
    if ch == 'c': return [R(200, xm, 200, xm - b, 50, 310)], 345, O, 22
    if ch == 'd': return [ring(w, b, x), [(w, b), (w, t)]], w, O, S - 8
    if ch == 'e': return [[(8, xm), (w, xm)] , R(200, xm, 200, xm - b, 0, 312)], w, O, 40
    if ch == 'f': return [R(210, t - 130, 125, 130, 78, 180) + [(85, b)], [(0, x), (215, x)]], 225, 16, 8
    if ch == 'g': return [ring(w, b, x), [(w, x)] + R(200, d + 150, 200, 150, 0, -150)], w, O, S - 8
    if ch == 'h': return [[(0, b), (0, t)], R(180, x - 180, 180, 180, 180, 0) + [(360, b)]], 360, S - 8, S - 8
    if ch == 'i': return [[(0, b), (0, x)], ('dot', 0, t)], 0, S - 6, S - 6
    if ch == 'ı': return [[(0, b), (0, x)]], 0, S - 6, S - 6
    if ch == 'j': return [[(110, x)] + R(0, d + 110, 110, 110, 0, -80), ('dot', 110, t)], 110, -30, S - 6
    if ch == 'k': return [[(0, b), (0, t)], [(310, x), (0, xm - 50)], [(110, xm + 5), (325, b)]], 325, S - 8, D
    if ch == 'l': return [[(0, t)] + R(100, b + 100, 100, 100, 180, 262)], 86, S - 6, 14
    if ch == 'm': return [[(0, b), (0, x)], R(150, x - 160, 150, 160, 180, 0) + [(300, b)], R(450, x - 160, 150, 160, 180, 0) + [(600, b)]], 600, S - 8, S - 8
    if ch == 'n': return [[(0, b), (0, x)], R(180, x - 180, 180, 180, 180, 0) + [(360, b)]], 360, S - 8, S - 8
    if ch == 'o': return [ring(w, b, x)], w, O, O
    if ch == 'p': return [ring(w, b, x), [(0, x), (0, d)]], w, S - 8, O
    if ch == 'q': return [ring(w, b, x), [(w, x), (w, d)]], w, O, S - 8
    if ch == 'r': return [[(0, b), (0, x)], R(185, x - 185, 185, 185, 180, 78)], 215, S - 8, 10
    if ch == 's': q = (x - xm) / 2; return [R(150, xm + q, 138, q, 28, 270, 2) + R(150, xm - q, 150, q, 90, -152, 2)[1:]], 300, 36, 36
    if ch == 't': return [[(90, t - 40)] + R(215, b + 125, 125, 125, 180, 275), [(0, x), (225, x)]], 230, 14, 18
    if ch == 'u': return [[(0, x)] + R(180, b + 180, 180, 180, 180, 360), [(360, x), (360, b)]], 360, S - 8, S - 8
    if ch == 'v': return [[(0, x), (180, b)], [(180, b), (360, x)]], 360, D, D
    if ch == 'w': return [[(0, x), (140, b)], [(140, b), (280, x)], [(280, x), (420, b)], [(420, b), (560, x)]], 560, D, D
    if ch == 'x': return [[(0, x), (330, b)], [(330, x), (0, b)]], 330, D, D
    if ch == 'y': return [[(0, x), (185, b)], [(370, x), (110, d)]], 370, D, D
    if ch == 'z': return [[(0, x), (300, x)], [(300, x), (0, b)], [(0, b), (300, b)]], 300, 34, 34
    if ch == '0': return [ring(400, b, t)], 400, 44, 44
    if ch == '1': return [[(0, t - 130), (170, t)], [(170, t), (170, b)]], 170, 90, 140
    if ch == '2': return [R(190, t - 185, 185, 185, 165, -38, 2) + [(0, b)], [(0, b), (385, b)]], 385, 50, 52
    if ch == '3': y = m + 20; return [R(180, (t + y) / 2, 165, (t - y) / 2, 150, -90, 2), R(180, (b + y) / 2, 195, (y - b) / 2, 90, -150, 2)], 380, 54, 54
    if ch == '4': return [[(275, t), (0, b + 165)], [(0, b + 165), (400, b + 165)], [(290, b), (290, b + 330)]], 400, 44, 44
    if ch == '5': return [[(340, t), (55, t)], [(55, t), (25, m + 25)], [(25, m + 25)] + R(185, b + 195, 195, 195, 118, -150, 2)], 380, 54, 54
    if ch == '6': return [R(195, b + 200, 195, 200, 0, 360), [(290, t)] + R(230, b + 200, 230, 330, 120, 180, 2)], 390, 49, 49
    if ch == '7': return [[(0, t), (370, t)], [(370, t), (120, b)]], 370, 58, 60
    if ch == '8': y = m + 25; return [R(195, (t + y) / 2, 165, (t - y) / 2, 0, 360), R(195, (b + y) / 2, 195, (y - b) / 2, 0, 360)], 390, 49, 49
    if ch == '9': return [R(195, t - 200, 195, 200, 0, 360), [(100, b)] + R(160, t - 200, 230, 330, -60, 0, 2)], 390, 49, 49
    if ch in '.…': n = 1 if ch == '.' else 3; return [('dot', i * 190, b) for i in range(n)], (n - 1) * 190, 60, 60
    if ch == ':': return [('dot', 0, b), ('dot', 0, x - 40)], 0, 70, 70
    if ch in ',;': return [[(30, b), (0, b - 110)]] + ([('dot', 30, x - 40)] if ch == ';' else []), 30, 50, 60
    if ch == '!': return [[(0, b + 190), (0, t)], ('dot', 0, b)], 0, 80, 80
    if ch == '?': return [R(165, t - 165, 165, 165, 170, -50, 2) + [(165, m - 60), (165, b + 190)], ('dot', 165, b)], 330, 40, 40
    if ch in "'’": return [[(0, t), (0, t - 110)]], 0, 60, 60
    if ch == '"': return [[(0, t), (0, t - 110)], [(140, t), (140, t - 110)]], 140, 60, 60
    if ch == '-': return [[(0, xm), (200, xm)]], 200, 60, 60
    if ch == '–': return [[(0, xm), (340, xm)]], 340, 60, 60
    if ch == '+': return [[(0, m - 30), (340, m - 30)], [(170, m - 200), (170, m + 140)]], 340, 50, 50
    if ch == '/': return [[(0, b - 60), (260, t + 40)]], 260, 30, 30
    if ch == '(': return [R(190, m, 190, 380, 125, 235, 2)], 90, 70, 30
    if ch == ')': return [R(-100, m, 190, 380, 55, -55, 2)], 90, 40, 70
    if ch == '%': return [R(105, t - 120, 105, 120, 0, 360), R(475, b + 120, 105, 120, 0, 360), [(450, t), (130, b)]], 580, 45, 45
    if ch == '&': return [[(430, b), (90, t - 190)] + R(200, t - 140, 125, 140, 200, -40, 2) + R(170, b + 165, 170, 165, 120, 300, 2) + [(420, b + 270)]], 430, 45, 20
    raise KeyError(ch)
MARKS = {'´': lambda c, y: [[(c - 25, y), (c + 50, y + 105)]], '^': lambda c, y: [[(c - 95, y), (c, y + 100)], [(c, y + 100), (c + 95, y)]],
    '~': lambda c, y: [[(c - 115 + i * 11.5, y + 45 + 38 * math.sin(i / 20 * 2 * math.pi)) for i in range(21)]], '`': lambda c, y: [[(c + 25, y), (c - 50, y + 105)]]}
COMP = {k: (v[0], v[1]) for k, v in dict(zip('áéíóúÁÉÍÓÚ', [c + '´' for c in 'aeıouAEIOU']), **dict(zip('âêôÂÊÔ', [c + '^' for c in 'aeoAEO'])), **dict(zip('ãõñÃÕ', [c + '~' for c in 'aonAO'])), **{'à': 'a`', 'À': 'A`', 'ç': 'c,', 'Ç': 'C,'}).items()}
CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzı0123456789.…:,;!?\'’"-–+/()%&' + ''.join(COMP)
def glyph(ch, h):
    if ch in COMP:
        base, mark = COMP[ch]; st, w, l, r = skeleton(base, h); st = list(st)
        if mark == ',': c = w * .56; st.append([(c, h), (c - 12, -50), ] ); st.append([(c - 12, -50), (c + 30, -95)]); st.append([(c + 30, -95), (c - 60, DESC + h * .7)])
        else: st += [('thin', s) for s in MARKS[mark](w / 2, (CAP if base.isupper() else XH) + 62)]
        if base == 'ı': l += 45; r += 45
        return st, w, l, r
    return skeleton(ch, h)
def outline(p, h):
    if p[0] == 'dot': return [[(p[1] + h * 1.2 * math.cos(a * math.pi / 10), p[2] + h * 1.2 * math.sin(a * math.pi / 10)) for a in range(20, 0, -1)]]
    if p[0] == 'thin': return outline(p[1], h * .84)
    q = [p[0]]
    for a in p[1:]:
        if math.hypot(a[0] - q[-1][0], a[1] - q[-1][1]) > 1: q.append(a)
    closed = len(q) > 8 and math.hypot(q[0][0] - q[-1][0], q[0][1] - q[-1][1]) < 2
    if closed: q = q[:-1]
    n = len(q); norm = []
    for i in range(n):
        a, c = (q[i - 1], q[(i + 1) % n]) if closed else (q[max(0, i - 1)], q[min(n - 1, i + 1)])
        dx, dy = c[0] - a[0], c[1] - a[1]; k = math.hypot(dx, dy) or 1; norm.append((-dy / k * h, dx / k * h))
    L = [(x + u, y + v) for (x, y), (u, v) in zip(q, norm)]; R = [(x - u, y - v) for (x, y), (u, v) in zip(q, norm)]
    if closed: return [L[::-1], R] if area(L) > 0 and area(L) > area(R) else ([R[::-1], L] if area(R) > area(L) else [L, R[::-1]])
    def cap(p0, u, v, s): # half circle from +n to -n (s=1, end) or back (s=-1, start)
        a0 = math.atan2(v, u); return [(p0[0] + h * math.cos(a0 - math.pi * i / 10), p0[1] + h * math.sin(a0 - math.pi * i / 10)) for i in range(1, 10)]
    return [L + cap(q[-1], *norm[-1], 1) + R[::-1] + cap(q[0], -norm[0][0], -norm[0][1], -1)]
def area(p): return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1])) / 2
def build(stroke=104, weight=600):
    h = stroke / 2; glyf = b''; loca = [0, 0]; metrics = [(500, 0)]; xs = [0]; ys = [0]; mp = mc = 0; chars = ' ' + CHARS
    for ch in chars:
        if ch == ' ': metrics.append((250, 0)); loca.append(len(glyf)); continue
        st, w, l, r = glyph(ch, h); pts = []; ends = []
        for s in st:
            for c in outline(s, h):
                if len(c) < 3: continue
                pts += [(round(x + l + h), round(y)) for x, y in c]; ends.append(len(pts) - 1)
        X = [p[0] for p in pts]; Y = [p[1] for p in pts]
        d = struct.pack('>hhhhh', len(ends), min(X), min(Y), max(X), max(Y)) + b''.join(struct.pack('>H', e) for e in ends) + b'\0\0' + b'\x41' + b'\x01' * (len(pts) - 1)
        lx = ly = 0; dx = b''; dy = b''
        for a, c in pts: dx += struct.pack('>h', a - lx); dy += struct.pack('>h', c - ly); lx, ly = a, c
        d += dx + dy; d += b'\0' * (-len(d) % 4); glyf += d; loca.append(len(glyf))
        metrics.append((round(w + l + r + 2 * h), min(X))); xs += X; ys += Y; mp = max(mp, len(pts)); mc = max(mc, len(ends))
    n = len(chars) + 1; asc, desc = 960, -260; codes = sorted((ord(c), i + 1) for i, c in enumerate(chars)) + [(0xFFFF, 0)]
    k = len(codes); e = int(math.log2(k)); sr = 2 * 2 ** e; pk = struct.pack
    sub = pk('>HHHHHHH', 4, 16 + 8 * k, 0, 2 * k, sr, e, 2 * k - sr) + b''.join(pk('>H', c) for c, _ in codes) + b'\0\0' + b''.join(pk('>H', c) for c, _ in codes) + b''.join(pk('>H', (g - c) & 0xFFFF if c != 0xFFFF else 1) for c, g in codes) + b'\0\0' * k
    names = [(1, 'Monolith Redonda'), (2, 'Regular'), (3, f'MonolithRedonda{weight}'), (4, 'Monolith Redonda'), (5, 'Version 1.0'), (6, f'MonolithRedonda-{weight}')]; st = b''; rec = b''
    for i, v in names: v = v.encode('utf-16-be'); rec += pk('>HHHHHH', 3, 1, 0x409, i, len(v), len(st)); st += v
    T = {'OS/2': pk('>HhHHHhhhhhhhhhhh10sLLLL4sHHHhhhHHLLhhHHH', 4, 550, weight, 5, 0, 500, 500, 0, 60, 500, 500, 0, 350, 60, 300, 0, b'\0' * 10, 1, 0, 0, 0, b'MONO', 0x40, 32, 0x2026, asc, desc, 0, asc, -desc, 1, 0, XH, CAP, 0, 32, 1),
        'cmap': pk('>HHHHL', 0, 1, 3, 1, 12) + sub, 'glyf': glyf, 'head': pk('>LLLLHHqqhhhhHHhhh', 0x10000, 0x10000, 0, 0x5F0F3CF5, 3, 1000, 0, 0, min(xs), min(ys), max(xs), max(ys), 0, 8, 2, 1, 0),
        'hhea': pk('>LhhhHhhhhhhhhhhhH', 0x10000, asc, desc, 0, max(m[0] for m in metrics), 0, 0, max(xs), 1, 0, 0, 0, 0, 0, 0, 0, n), 'hmtx': b''.join(pk('>Hh', *m) for m in metrics),
        'loca': b''.join(pk('>L', v) for v in loca), 'maxp': pk('>LHHHHHHHHHHHHHH', 0x10000, n, mp, mc, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0), 'name': pk('>HHH', 0, len(names), 6 + 12 * len(names)) + rec + st, 'post': pk('>LLhhLLLLL', 0x30000, 0, -100, 50, 0, 0, 0, 0, 0)}
    cs = lambda b: sum(struct.unpack('>%dL' % (len(b + b'\0' * (-len(b) % 4)) // 4), b + b'\0' * (-len(b) % 4))) & 0xFFFFFFFF
    nt = len(T); e = int(math.log2(nt)); out = pk('>LHHHH', 0x10000, nt, 16 * 2 ** e, e, 16 * nt - 16 * 2 ** e); off = 12 + 16 * nt; body = b''; ho = 0
    for tag in sorted(T):
        b = T[tag]; out += tag.encode().ljust(4) + pk('>LLL', cs(b), off + len(body), len(b))
        if tag == 'head': ho = off + len(body)
        body += b + b'\0' * (-len(b) % 4)
    f = bytearray(out + body); f[ho + 8:ho + 12] = pk('>L', (0xB1B0AFBA - cs(bytes(f))) & 0xFFFFFFFF); return bytes(f)
if __name__ == '__main__':
    from pathlib import Path
    out = Path(__file__).resolve().parents[1] / 'web' / 'fonts'
    for stroke, weight in ((88, 500), (126, 700)):
        (out / f'monolith-redonda-{weight}.ttf').write_bytes(build(stroke, weight))
        print(f'monolith-redonda-{weight}.ttf')
