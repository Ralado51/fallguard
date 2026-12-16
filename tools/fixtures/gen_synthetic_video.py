"""Gera o vídeo SINTÉTICO autoral `synthetic-walk-fall.webm`.

Uma figura animada caminha e vai ao chão. NÃO há pessoa real nem queda física. É fixture de
teste (pipeline/privacidade) e entrada rotulada SYNTHETIC (samples/catalog.json); nunca
evidência de desempenho nem validação em humanos.

Uso (da raiz do repositório):
    uv run --no-project --with numpy --with imageio --with imageio-ffmpeg \
        python tools/fixtures/gen_synthetic_video.py [diretório_de_saída]
Saída padrão: data/samples/ (ignorada pelo Git). WebM/VP9: o Chromium de teste não decodifica H.264.
"""
import sys
import math
import os

import imageio.v3 as iio
import numpy as np

W, H = 640, 480
FPS = 30
DUR_WALK = 3.0
DUR_FALL = 0.8
DUR_LIE = 2.2
BG = np.array([235, 235, 235], dtype=np.uint8)
FG = np.array([40, 40, 48], dtype=np.uint8)

def rot(p, cx, cy, deg):
    a = math.radians(deg)
    x, y = p[0] - cx, p[1] - cy
    return (cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a))

def line(img, p, q, width):
    n = int(max(abs(q[0] - p[0]), abs(q[1] - p[1])) * 2) + 1
    for t in np.linspace(0, 1, n):
        x, y = int(p[0] + (q[0] - p[0]) * t), int(p[1] + (q[1] - p[1]) * t)
        y0, y1 = max(0, y - width), min(H, y + width + 1)
        x0, x1 = max(0, x - width), min(W, x + width + 1)
        img[y0:y1, x0:x1] = FG

def disc(img, c, r):
    yy, xx = np.mgrid[:H, :W]
    m = (xx - c[0]) ** 2 + (yy - c[1]) ** 2 <= r * r
    img[m] = FG

def frame_factory():
    total = int((DUR_WALK + DUR_FALL + DUR_LIE) * FPS)
    hip0 = (320, 250)  # quadril parado; pernas balançam; depois corpo inteiro tomba.
    for i in range(total):
        t = i / FPS
        img = np.tile(BG, (H, W, 1))
        # piso
        img[H - 40 : H, :] = np.array([200, 200, 205], dtype=np.uint8)

        if t < DUR_WALK:
            phase = t / DUR_WALK * 4 * math.pi
            swing = 28 * math.sin(phase)
            hip = hip0
            neck = (hip[0], hip[1] - 90)
            head = (hip[0], hip[1] - 118)
            knees = [(hip[0] + swing * 0.5, hip[1] + 55), (hip[0] - swing * 0.5, hip[1] + 55)]
            feet = [(hip[0] + swing, hip[1] + 110), (hip[0] - swing, hip[1] + 110)]
            arms = [(hip[0] - 45 + swing * 0.3, hip[1] - 20), (hip[0] + 45 - swing * 0.3, hip[1] - 20)]
            hands = [(hip[0] - 62 + swing * 0.4, hip[1] + 25), (hip[0] + 62 - swing * 0.4, hip[1] + 25)]
        else:
            tf = t - DUR_WALK
            frac = min(1.0, tf / DUR_FALL)
            ease = frac * frac  # acelera ao cair
            deg = 85 * ease
            ground_hip = (320, H - 40 - 45)  # quadril deitado junto ao piso
            hip = (hip0[0] + (ground_hip[0] - hip0[0]) * ease, hip0[1] + (ground_hip[1] - hip0[1]) * ease)
            # corpo tomba: pescoço e cabeça giram em torno do quadril
            neck = rot((hip[0], hip[1] - 90), hip[0], hip[1], deg)
            head = rot((hip[0], hip[1] - 118), hip[0], hip[1], deg)
            knees = [rot((hip[0] + 15, hip[1] + 55), hip[0], hip[1], deg * 0.6),
                     rot((hip[0] - 15, hip[1] + 55), hip[0], hip[1], deg * 0.9)]
            feet = [rot((hip[0] + 25, hip[1] + 110), hip[0], hip[1], deg * 0.4),
                    rot((hip[0] - 25, hip[1] + 110), hip[0], hip[1], deg * 0.8)]
            arms = [rot((hip[0] - 45, hip[1] - 20), hip[0], hip[1], deg * 1.15),
                    rot((hip[0] + 45, hip[1] - 20), hip[0], hip[1], deg * 1.05)]
            hands = [rot((hip[0] - 62, hip[1] + 25), hip[0], hip[1], deg * 1.2),
                     rot((hip[0] + 62, hip[1] + 25), hip[0], hip[1], deg * 1.1)]

        line(img, neck, hip, 9)                      # tronco
        line(img, neck, (neck[0], head[1] + 8), 7)   # cervical
        disc(img, head, 20)                          # cabeça
        for k, f in zip(knees, feet):
            line(img, hip, k, 8); line(img, k, f, 7)
        for a, h in zip(arms, hands):
            sh = (neck[0] + (a[0] - neck[0]) * 0.1, neck[1] + (a[1] - neck[1]) * 0.1)
            line(img, neck, a, 7); line(img, a, h, 6)
        yield np.asarray(img)

if __name__ == "__main__":
    out_dir = sys.argv[1] if len(sys.argv) > 1 else "data/samples"
    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, "synthetic-walk-fall.webm")
    frames = list(frame_factory())
    iio.imwrite(out, frames, fps=FPS, codec="libvpx-vp9", output_params=["-crf", "32", "-b:v", "0"])
    print(f"ok: {out} ({os.path.getsize(out)} bytes, {len(frames)} frames)")
