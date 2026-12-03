export const PARK_NAME = 'Công viên demo';

export const PARK_STATIONS = {
  BIN_SIM_001: { code: 'CV-01', location: 'Cổng chính', landmark: 'Bên phải lối vào, cạnh bảng nội quy', x: 18, y: 53 },
  BIN_SIM_002: { code: 'CV-02', location: 'Ven hồ', landmark: 'Cạnh ghế đá ở bờ phía bắc', x: 60, y: 24 },
  BIN_SIM_003: { code: 'CV-03', location: 'Khu vui chơi', landmark: 'Cạnh lối ra của khu vui chơi', x: 81, y: 73 },
};

export const DEMO_DEVICES = {
  BIN_SIM_001: 'smartbin-sim-demo',
  BIN_SIM_002: 'smartbin-sim-002-demo',
  BIN_SIM_003: 'smartbin-sim-003-demo',
  BIN_WOKWI_001: 'smartbin-wokwi-demo',
};

export function parkConfiguration(env) {
  return {
    parkName: env.PARK_NAME || undefined,
    stations: env.PARK_STATIONS ? JSON.parse(env.PARK_STATIONS) : undefined,
  };
}
