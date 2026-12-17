/**
 * Série IMU SINTÉTICA embutida para o fluxo de um clique em /demo.
 * Autoral e determinística; rotulada SYNTHETIC pelo chamador. Não é dataset nem pessoa real.
 */
import { parseImuCsv, type ImuParseResult } from "../imu/imu";

export function parseImuCsvForDemo(): ImuParseResult {
  const lines = [
    "# FallGuard série SINTÉTICA de demonstração (autoral; sem pessoa real)",
    "# input_mode: SYNTHETIC",
    "# accel_unit: m/s2",
    "# gyro_unit: rad/s",
    "t_s,ax,ay,az,gx,gy,gz",
  ];
  for (let i = 0; i < 100; i++) {
    const t = i / 50;
    const hit = t >= 0.8 && t < 0.92;
    lines.push(`${t.toFixed(3)},${hit ? 24 : 0},${hit ? 18 : 0},${hit ? 35.8 : 9.80665},${hit ? 6.5 : 0},0,0`);
  }
  return parseImuCsv(lines.join("\n"));
}
