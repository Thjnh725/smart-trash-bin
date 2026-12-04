/**
 * Cấu hình tập trung cho mô hình 3D và thuật toán Smart Trash Bin.
 * Mọi kích thước đều dùng đơn vị cm (1 đơn vị Three.js = 1 cm) để dễ đối chiếu thực tế.
 *
 * ĐỐI CHIẾU DỰ ÁN HIỆN CÓ:
 * - Ánh xạ GPIO chính đối chiếu từ `03_Firmware_ESP32/ArduinoIDE_Wokwi/smartbin_node/config.h`
 *   và demo `12_Demo_Wokwi_74HC595/sketch.ino` + `diagram.json`.
 * - Lưu ý: Tệp `esp32-74hc595-mqtt.html` của giảng viên chưa có trong repository cục bộ
 *   (theo `readme.md` gốc chỉ mới thấy tên trên OneDrive, chưa đọc được nội dung),
 *   do đó việc gộp 74HC595 với firmware MQTT và toàn bộ kích thước cơ khí là giả định kỹ thuật.
 */

export const DEFAULT_CONFIG = {
  // Kích thước thùng rác (giả định cơ khí, đơn vị cm)
  widthCm: 26,
  depthCm: 26,
  heightCm: 45,
  wallThicknessCm: 0.45,
  lidThicknessCm: 1.6,
  lidOverhangCm: 0.6,
  lidMaxAngleDeg: 90,

  // Vị trí cảm biến (cm)
  // HC-SR04 #1 gắn trên ĐỈNH thùng như thùng rác cảm ứng thương mại: trên vành cố định ở mép trước
  // (nhô ra trước mép nắp), mắt cảm biến hướng LÊN (+Y). Người dùng vẫy tay phía trên mép trước thùng.
  // Không gắn lên tấm nắp (nắp lật sẽ làm cảm biến quay theo) và không gắn sau bản lề
  // (nắp mở 90° đứng sát chùm sóng phía sau, dội sóng làm cảm biến tưởng còn tay).
  // GIẢ ĐỊNH CƠ KHÍ: vị trí chỉnh được trong cấu hình, cần đo lại theo thùng thật.
  handSensorFrontOffsetCm: 2.6, // tâm cảm biến nằm trước mặt trước thân thùng bao nhiêu cm
  handSensorMountHeightCm: 0.5, // mặt cảm biến cao hơn mép trên thân thùng bao nhiêu cm
  // HC-SR04 #2 gắn mặt dưới cánh nắp lật, chiếu thẳng xuống khoang rác khi nắp đóng
  fillSensorForwardOffsetCm: 0.5,

  // Hiệu chuẩn & tham số thuật toán khớp `03_Firmware_ESP32/.../config.h`
  handTriggerCm: 20,
  handApproachDistanceCm: 14,
  handIdleDistanceCm: 75,
  handConsecutiveSamples: 2,
  handLeaveTimeoutMs: 3000,

  lidClosedStableMs: 1000,
  emptyDistanceCm: 40,
  fullDistanceCm: 5,
  medianWindowSize: 5,
  sampleIntervalMs: 200,
  levelSampleIntervalMs: 1000,
  fillReportStep: 5,
  remoteOpenHoldMs: 10000,

  // Hysteresis cảnh báo đầy (%)
  alertOnPct: 90,
  alertOffPct: 80,

  // Tốc độ chuyển động cơ khí minh họa & chu kỳ telemetry (khớp firmware: định kỳ 60 s, >=1s min gap)
  lidSpeedDegPerSec: 135,
  telemetryIntervalMs: 60000, // khớp TELEMETRY_MS của firmware v5 (gửi ngay khi đổi, định kỳ 60 s)
  minPublishGapMs: 1000,
  fwVersion: 'sim3d-2.0',
};

/**
 * Bảng ánh xạ linh kiện 3D với chân GPIO ESP32 DevKit v1 + 74HC595.
 * Khớp `03_Firmware_ESP32/.../config.h` và `12_Demo_Wokwi_74HC595/sketch.ino`.
 */
export const GPIO_MAPPING = [
  {
    component: 'HC-SR04 #1 (Phát hiện tay — trên đỉnh, mép trước, hướng lên)',
    interface: 'Ultrasonic TRIG / ECHO',
    pins: 'TRIG: GPIO 5 | ECHO: GPIO 18 (mạch thật qua cầu chia áp 1kΩ/2kΩ)',
    wireColor: 'Xanh dương',
    source: 'config.h & sketch.ino',
  },
  {
    component: 'HC-SR04 #2 (Đo mức rác — dưới nắp)',
    interface: 'Ultrasonic TRIG / ECHO',
    pins: 'TRIG: GPIO 19 | ECHO: GPIO 21 (mạch thật qua cầu chia áp 1kΩ/2kΩ)',
    wireColor: 'Xanh lá',
    source: 'config.h & sketch.ino',
  },
  {
    component: 'Servo SG90 (Cơ cấu đóng/mở nắp)',
    interface: 'PWM 50 Hz',
    pins: 'PWM: GPIO 13 | VCC: 5V riêng | GND chung',
    wireColor: 'Vàng (PWM)',
    source: 'config.h & sketch.ino',
  },
  {
    component: 'IC dịch thanh ghi 74HC595N',
    interface: 'Shift Register (shiftOut)',
    pins: 'DS: GPIO 23 | SHCP: GPIO 22 | STCP: GPIO 25 | OE: GND | MR: 3V3',
    wireColor: 'Tím',
    source: '12_Demo_Wokwi_74HC595/sketch.ino',
  },
  {
    component: 'Thanh 8 LED mức rác',
    interface: 'Ngõ ra song song Q0..Q7 của 74HC595',
    pins: 'Q0..Q5 (xanh lá), Q6..Q7 (đỏ) → mỗi LED qua điện trở 1 kΩ → GND',
    wireColor: 'Tím',
    source: '12_Demo_Wokwi_74HC595/diagram.json',
  },
  {
    component: 'LED đỏ cảnh báo đầy (≥90% / <80%)',
    interface: 'Digital Output',
    pins: 'GPIO 27 (qua điện trở 220Ω–1kΩ)',
    wireColor: 'Cam',
    source: 'config.h & sketch.ino',
  },
  {
    component: 'Còi Buzzer cảnh báo',
    interface: 'Digital / PWM Output',
    pins: 'GPIO 14',
    wireColor: 'Cam',
    source: 'config.h & sketch.ino',
  },
  {
    component: 'Khối nguồn 5V DC & 3.3V',
    interface: 'Power Rail',
    pins: '5V → VIN ESP32, Servo, 2×HC-SR04 | 3.3V → 74HC595 VCC & MR',
    wireColor: 'Đỏ (+5V), Đen (GND)',
    source: 'config.h & diagram.json',
  },
];

export const WIRE_LEGEND = [
  { color: '#ef4444', label: 'Đỏ: Nguồn +5V' },
  { color: '#334155', label: 'Đen: Mass (GND)' },
  { color: '#38bdf8', label: 'Xanh dương: HC-SR04 Tay (GPIO 5/18)' },
  { color: '#22c55e', label: 'Xanh lá: HC-SR04 Mức rác (GPIO 19/21)' },
  { color: '#facc15', label: 'Vàng: PWM Servo SG90 (GPIO 13)' },
  { color: '#a855f7', label: 'Tím: 74HC595 & 8 LED (GPIO 23/22/25)' },
  { color: '#f97316', label: 'Cam: LED cảnh báo & Còi (GPIO 27/14)' },
];

export const ASSUMPTIONS_LIST = [
  'Tài liệu giảng viên esp32-74hc595-mqtt.html chưa có bản đọc được trong dự án (theo readme.md gốc mới chỉ thấy trên OneDrive ở trạng thái Loading); do đó phần tích hợp 74HC595 với firmware MQTT dựa trên hợp nhất 03_Firmware_ESP32 và 12_Demo_Wokwi_74HC595.',
  'Kích thước thùng mặc định 26 × 26 × 45 cm (thành dày 0.45 cm, nắp dày 1.6 cm, gờ nắp 0.6 cm) là giả định cơ khí để khớp khoảng cách hiệu chuẩn cảm biến rỗng 40 cm và đầy 5 cm.',
  'HC-SR04 #1 phát hiện tay gắn trên đỉnh thùng, trên vành cố định nhô ra trước mép nắp khoảng 2.6 cm, hướng thẳng lên (+Y) giống thùng rác cảm ứng thương mại: người dùng vẫy tay phía trên mép trước, cách ≤ 20 cm. Cảm biến không gắn lên tấm nắp nên không quay theo khi nắp lật, và nắp mở về phía sau nên không che chùm sóng. Vị trí là giả định cơ khí, chỉnh được trong cấu hình.',
  'HC-SR04 #2 đo mức rác gắn mặt dưới nắp lật, chiếu xuống khoang chứa (-Y) và chỉ đo khi nắp đóng ổn định ≥ 1 giây.',
  'Servo SG90 gắn ở giá đỡ sau-phải cạnh trục bản lề, truyền động qua tay đòn và thanh đẩy minh họa; đây là mô hình 3D minh họa kỹ thuật, không phải bản vẽ chế tạo CAD hay dữ liệu in 3D.',
];

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

/**
 * Chuẩn hóa và giới hạn an toàn cho các thông số cấu hình người dùng nhập.
 * Đảm bảo khoảng cách rỗng luôn lớn hơn khoảng cách đầy ít nhất 5 cm và
 * vị trí cảm biến tay nằm gọn trong chiều cao thân thùng.
 */
export function normalizeConfig(input = {}) {
  const merged = { ...DEFAULT_CONFIG, ...input };

  merged.widthCm = clamp(Number(merged.widthCm) || DEFAULT_CONFIG.widthCm, 16, 60);
  merged.depthCm = clamp(Number(merged.depthCm) || DEFAULT_CONFIG.depthCm, 16, 60);
  merged.heightCm = clamp(Number(merged.heightCm) || DEFAULT_CONFIG.heightCm, 25, 90);
  merged.wallThicknessCm = clamp(Number(merged.wallThicknessCm) || DEFAULT_CONFIG.wallThicknessCm, 0.25, 1.5);
  merged.lidThicknessCm = clamp(Number(merged.lidThicknessCm) || DEFAULT_CONFIG.lidThicknessCm, 0.8, 4.0);
  merged.lidMaxAngleDeg = clamp(Number(merged.lidMaxAngleDeg) || DEFAULT_CONFIG.lidMaxAngleDeg, 30, 90);

  // Cụm cảm biến tay phải nằm trước mép nắp (gờ nắp + nửa giá đỡ 1.4 cm) để nắp đóng/mở không chạm.
  const lidOverhang = Number(merged.lidOverhangCm) || DEFAULT_CONFIG.lidOverhangCm;
  merged.handSensorFrontOffsetCm = clamp(
    Number(merged.handSensorFrontOffsetCm) || DEFAULT_CONFIG.handSensorFrontOffsetCm,
    lidOverhang + 1.6,
    8
  );
  merged.handSensorMountHeightCm = clamp(
    Number(merged.handSensorMountHeightCm) ?? DEFAULT_CONFIG.handSensorMountHeightCm,
    0,
    4
  );
  merged.fillSensorForwardOffsetCm = clamp(
    Number(merged.fillSensorForwardOffsetCm) ?? DEFAULT_CONFIG.fillSensorForwardOffsetCm,
    -merged.depthCm * 0.25,
    merged.depthCm * 0.25
  );

  merged.handTriggerCm = clamp(Number(merged.handTriggerCm) || DEFAULT_CONFIG.handTriggerCm, 5, 45);
  merged.fullDistanceCm = clamp(Number(merged.fullDistanceCm) || DEFAULT_CONFIG.fullDistanceCm, 2, 25);
  merged.emptyDistanceCm = clamp(
    Number(merged.emptyDistanceCm) || DEFAULT_CONFIG.emptyDistanceCm,
    merged.fullDistanceCm + 5,
    120
  );

  merged.handLeaveTimeoutMs = clamp(Number(merged.handLeaveTimeoutMs) || DEFAULT_CONFIG.handLeaveTimeoutMs, 500, 15000);
  merged.lidClosedStableMs = clamp(Number(merged.lidClosedStableMs) || DEFAULT_CONFIG.lidClosedStableMs, 200, 5000);

  return merged;
}
