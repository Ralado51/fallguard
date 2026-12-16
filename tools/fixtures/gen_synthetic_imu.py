"""Gera a fixture SINTÉTICA autoral `synthetic-imu-impact.csv` (replay IMU de pulso).

Série sintética a 50 Hz com gravidade em repouso e um impacto em t=2,0 s seguido de
recuperação. NÃO vem de dataset, relógio ou pessoa real. É entrada rotulada SYNTHETIC
(samples/catalog.json), só para exercitar o pipeline RF06/RF07/RF08; nunca evidência de
desempenho nem validação em humanos.

Uso (da raiz do repositório):
    python tools/fixtures/gen_synthetic_imu.py [diretório_de_saída]
Saída padrão: data/samples/ (ignorada pelo Git).
Formato: comentários `# accel_unit: m/s2` e `# gyro_unit: rad/s`, depois CSV
t_s,ax,ay,az,gx,gy,gz (acelerômetro em m/s², giroscópio em rad/s, referencial do pulso).
"""
from __future__ import annotations

import math
import os
import sys

RATE_HZ = 50
DURATION_S = 5.0
IMPACT_AT_S = 2.0
G = 9.80665


def sample(t: float) -> tuple[float, float, float, float, float, float]:
    # Pequeno ruído determinístico (sem RNG) para não parecer sinal perfeito.
    wobble = 0.08 * math.sin(2 * math.pi * 0.7 * t)
    ax, ay, az = wobble, 0.05 * math.cos(2 * math.pi * 0.3 * t), G
    gx, gy, gz = 0.02 * math.sin(2 * math.pi * 0.5 * t), 0.02 * math.cos(2 * math.pi * 0.5 * t), 0.01
    dt = t - IMPACT_AT_S
    if 0.0 <= dt < 0.12:
        # Fase de impacto: pico de aceleração (~42 m/s²) e velocidade angular (~6,5 rad/s).
        env = math.exp(-((dt - 0.04) / 0.035) ** 2)
        ax += 24.0 * env
        ay += 18.0 * env
        az += 26.0 * env
        gx += 6.5 * env
        gy -= 4.0 * env
    elif 0.12 <= dt < 0.6:
        # Recuperação: oscilação decrescente até ~1 g.
        env = math.exp(-(dt - 0.12) * 6.0)
        az += 6.0 * env * math.sin(2 * math.pi * 4.0 * (dt - 0.12))
        gx += 1.2 * env * math.cos(2 * math.pi * 4.0 * (dt - 0.12))
    return ax, ay, az, gx, gy, gz


def main() -> None:
    out_dir = sys.argv[1] if len(sys.argv) > 1 else "data/samples"
    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, "synthetic-imu-impact.csv")
    n = int(round(RATE_HZ * DURATION_S))
    lines = [
        "# FallGuard fixture SINTETICA (autoral, sem pessoa real, sem queda fisica)",
        "# input_mode: SYNTHETIC",
        "# accel_unit: m/s2",
        "# gyro_unit: rad/s",
        "t_s,ax,ay,az,gx,gy,gz",
    ]
    for i in range(n):
        t = i / RATE_HZ
        vals = sample(t)
        lines.append(f"{t:.3f}," + ",".join(f"{v:.4f}" for v in vals))
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")
    print(f"ok: {out} ({os.path.getsize(out)} bytes, {n} amostras @ {RATE_HZ} Hz)")


if __name__ == "__main__":
    main()
