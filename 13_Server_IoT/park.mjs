export const PARK_NAME = 'Công viên demo';

export const PARK_STATIONS = {
  BIN_SIM_001: { code: 'CV-01', location: 'Cổng chính', landmark: 'Bên phải lối vào, cạnh bảng nội quy', x: 18, y: 53 },
  BIN_SIM_002: { code: 'CV-02', location: 'Ven hồ', landmark: 'Cạnh ghế đá ở bờ phía bắc', x: 60, y: 24 },
  BIN_SIM_003: { code: 'CV-03', location: 'Khu vui chơi', landmark: 'Cạnh lối ra của khu vui chơi', x: 81, y: 73 },
  BIN_SIM_004: { code: 'CV-04', location: 'Bãi đỗ xe', landmark: 'Góc bãi xe máy, gần chốt bảo vệ', x: 13, y: 84 },
  BIN_SIM_005: { code: 'CV-05', location: 'Ven hồ phía nam', landmark: 'Đầu cầu gỗ ngắm cảnh', x: 58, y: 74 },
  BIN_SIM_006: { code: 'CV-06', location: 'Sân thể thao', landmark: 'Cạnh khán đài sân bóng mini', x: 33, y: 27 },
  BIN_SIM_007: { code: 'CV-07', location: 'Khu ẩm thực', landmark: 'Giữa dãy ki-ốt đồ uống', x: 87, y: 40 },
  BIN_SIM_008: { code: 'CV-08', location: 'Nhà vệ sinh công cộng', landmark: 'Lối vào khu vệ sinh', x: 32, y: 74 },
};

export const DEMO_DEVICES = {
  BIN_SIM_001: 'smartbin-sim-demo',
  BIN_SIM_002: 'smartbin-sim-002-demo',
  BIN_SIM_003: 'smartbin-sim-003-demo',
  BIN_SIM_004: 'smartbin-sim-004-demo',
  BIN_SIM_005: 'smartbin-sim-005-demo',
  BIN_SIM_006: 'smartbin-sim-006-demo',
  BIN_SIM_007: 'smartbin-sim-007-demo',
  BIN_SIM_008: 'smartbin-sim-008-demo',
  BIN_WOKWI_001: 'smartbin-wokwi-demo',
};

export function parkConfiguration(env) {
  return {
    parkName: env.PARK_NAME || undefined,
    stations: env.PARK_STATIONS ? JSON.parse(env.PARK_STATIONS) : undefined,
  };
}
