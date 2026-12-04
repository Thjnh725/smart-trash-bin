// =====================================================================
// tao_sketch_wokwi_web.mjs - Tạo thư mục Wokwi_Web_v5 từ mã nguồn PlatformIO v5.
//
// Mục đích: wokwi.com chỉ nhận một sketch phẳng (sketch.ino + các file .h),
// không có build_flags như PlatformIO. Script này chép đúng firmware v5,
// chỉ thêm một dòng bật chế độ cloud (LOCAL_DEMO 0 -> broker MQTT Cloud, TLS 8883).
// Logic nghiệp vụ, chân GPIO và sơ đồ mạch giữ nguyên như PlatformIO.
//
// Chạy:   node tao_sketch_wokwi_web.mjs           (tạo lại thư mục)
//         node tao_sketch_wokwi_web.mjs --check   (báo lỗi nếu thư mục cũ hơn PlatformIO)
// =====================================================================
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const root = new URL('./', import.meta.url);
const pio = new URL('PlatformIO/', root);
const out = new URL('Wokwi_Web_v5/', root);

const HEADER = `// =====================================================================
// SKETCH CHO WOKWI.COM - TỰ ĐỘNG TẠO TỪ PlatformIO/src/main.cpp (v5)
// Không sửa trực tiếp: sửa main.cpp rồi chạy "node tao_sketch_wokwi_web.mjs".
//
// LOCAL_DEMO 0 = kết nối broker MQTT Cloud (EMQX Serverless) qua TLS cổng 8883, có kiểm tra
// chứng chỉ bằng root_ca.h và gửi SNI theo tên máy trong MQTT_BROKER.
// Thông tin kết nối nằm trong secrets.h (tự tạo trên wokwi.com từ secrets.example.h).
// Sketch được chia sẻ công khai -> secrets.h CHỈ chứa tài khoản thiết bị demo
// giới hạn topic smartbin/BIN_WOKWI_001/#, KHÔNG chứa tài khoản quản trị/server.
// =====================================================================
#define LOCAL_DEMO 0
`;

const SECRETS = `// =====================================================================
// secrets.example.h - MẪU cho sketch wokwi.com (phương án B, broker MQTT Cloud có TLS).
// Trên wokwi.com: tạo file mới tên "secrets.h", dán nội dung này rồi điền giá trị.
//
// CẢNH BÁO: project wokwi.com chia sẻ công khai -> ai có link đều đọc được secrets.h.
// Chỉ điền tài khoản THIẾT BỊ DEMO smartbin-wokwi (chỉ được phép smartbin/BIN_WOKWI_001/#)
// và mật khẩu ứng dụng riêng của BIN_WOKWI_001. Không dùng tài khoản của server.
// =====================================================================
#pragma once

// Wokwi.com: giữ nguyên Wokwi-GUEST, mật khẩu rỗng.
#define WIFI_SSID      "Wokwi-GUEST"
#define WIFI_PASSWORD  ""

// Tên máy broker, KHÔNG kèm mqtts:// và :8883 (dùng làm SNI - EMQX bắt buộc).
// EMQX Cloud: Deployment > Overview > Connection Information > Address
#define MQTT_BROKER    "your-deployment.ala.region.emqxsl.com"
// EMQX Cloud: Access Control > Authentication - tài khoản smartbin-wokwi
#define MQTT_USERNAME  "smartbin-wokwi"
#define MQTT_PASSWORD  "YOUR_WOKWI_DEVICE_PASSWORD"

// Mật khẩu xác thực ứng dụng, khớp giá trị BIN_WOKWI_001 trong DEVICE_PASSWORDS của server.
#define DEVICE_APP_PASSWORD "YOUR_WOKWI_APP_PASSWORD"
`;

const LIBRARIES = `# Thư viện cho wokwi.com (Library Manager). Phiên bản khớp platformio.ini.
ESP32Servo@0.13.0
PubSubClient
ArduinoJson
`;

async function buildFiles() {
  const read = (path) => readFile(new URL(path, pio), 'utf8');
  const main = (await read('src/main.cpp')).replace(/\r\n/g, '\n');
  // Bỏ khối cấu hình local (mật khẩu demo loopback) khỏi sketch công khai: bản web luôn đọc secrets.h.
  const LOCAL_BLOCK = /#if LOCAL_DEMO\n#define WIFI_SSID[\s\S]*?#else\n(#include "secrets\.h"\n#include "root_ca\.h"\n)#endif\n/;
  if (!LOCAL_BLOCK.test(main)) throw new Error('Không tìm thấy khối cấu hình LOCAL_DEMO trong main.cpp - cập nhật script.');
  return {
    'sketch.ino': HEADER + main.replace(LOCAL_BLOCK, '$1'),
    'config.h': await read('include/config.h'),
    'root_ca.h': await read('include/root_ca.h'),
    'smartbin_logic.h': await read('lib/SmartBinLogic/smartbin_logic.h'),
    'diagram.json': await read('diagram.json'),
    'secrets.example.h': SECRETS,
    'libraries.txt': LIBRARIES,
  };
}

const files = await buildFiles();
if (process.argv.includes('--check')) {
  const stale = [];
  for (const [name, content] of Object.entries(files)) {
    const current = await readFile(new URL(name, out), 'utf8').catch(() => null);
    if (current !== content) stale.push(name);
  }
  if (stale.length) {
    console.error(`Wokwi_Web_v5 chưa khớp PlatformIO: ${stale.join(', ')}. Chạy: node tao_sketch_wokwi_web.mjs`);
    process.exit(1);
  }
  console.log('Wokwi_Web_v5 khớp với PlatformIO v5.');
} else {
  await mkdir(out, { recursive: true });
  for (const [name, content] of Object.entries(files)) await writeFile(new URL(name, out), content);
  console.log(`Đã tạo ${Object.keys(files).length} file trong Wokwi_Web_v5/`);
}
