#!/usr/bin/env python3
"""Gera a imagem estática Open Graph/Twitter do FallGuard (1200x630 PNG, sem terceiros).

Arte original por código: fundo teal, escudo geométrico simples (mesmo motivo do logo),
textos de aviso do protótipo. Sem pessoas, rostos, marcas ou métricas. Reproduzível:
    uv run --with pillow python tools/gen_og_image.py web/public/og-image.png
"""
import sys
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else "web/public/og-image.png"
W, H = 1200, 630
BG = (12, 44, 68)
TEAL = (23, 84, 138)
LIGHT = (232, 244, 248)
MUTED = (178, 210, 222)
ACCENT = (94, 210, 190)

img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)
# faixa superior e moldura discreta
d.rectangle([0, 0, W, 14], fill=ACCENT)
d.rounded_rectangle([36, 36, W - 36, H - 36], radius=24, outline=(38, 96, 128), width=3)

# escudo geométrico original (motivo simples, sem marca de terceiros)
cx, cy = 170, 220
shield = [(cx, cy - 110), (cx + 95, cy - 78), (cx + 95, cy + 10), (cx + 62, cy + 76),
          (cx, cy + 112), (cx - 62, cy + 76), (cx - 95, cy + 10), (cx - 95, cy - 78)]
d.polygon(shield, fill=TEAL, outline=LIGHT, width=5)
d.line([(cx - 42, cy + 4), (cx - 10, cy + 38), (cx + 48, cy - 32)], fill=ACCENT, width=14, joint="curve")

def font(size, bold=True):
    for p in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ):
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            continue
    return ImageFont.load_default()

d.text((310, 112), "FallGuard", font=font(92), fill=LIGHT)
d.text((314, 222), "Protótipo experimental · modo de teste", font=font(34, False), fill=ACCENT)
d.text((314, 286), "Não é dispositivo médico · não previne quedas", font=font(34, False), fill=MUTED)
d.text((314, 350), "Sem validação clínica · nenhum contato real", font=font(30, False), fill=MUTED)

# três selos de rótulo (texto, sem métricas)
x = 90
for label, color in (("LIVE", ACCENT), ("REPLAY", (240, 196, 96)), ("SYNTHETIC", (200, 170, 240))):
    w = 28 + len(label) * 19
    d.rounded_rectangle([x, 500, x + w, 556], radius=12, outline=color, width=4)
    d.text((x + 16, 512), label, font=font(28), fill=color)
    x += w + 22

d.text((90, 584), "Evidências rotuladas · cobertura por sensor visível · modo TESTE",
       font=font(24, False), fill=MUTED)
img.save(OUT, format="PNG", optimize=True)
print(f"ok: {OUT} {img.size}")
