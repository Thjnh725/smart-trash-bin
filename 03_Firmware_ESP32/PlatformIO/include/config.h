// =====================================================================
// config.h - CẤU HÌNH KHÔNG BÍ MẬT (được phép đưa vào báo cáo / Git)
// Thông tin Wi-Fi và broker MQTT Cloud (EMQX, HiveMQ...) nằm trong secrets.h
// =====================================================================
#pragma once

// ---------------- Định danh thùng ----------------------------------------
// QUY ƯỚC MÃ THÙNG (dùng chung toàn hệ thống):
//   BIN001, BIN002, BIN003  -> 3 thùng trong mô phỏng 3D (source = "sim3d")
//   BIN_REAL_001            -> ESP32 thật                 (source = "esp32")
//   BIN_WOKWI_001           -> ESP32 chạy trên Wokwi       (source = "wokwi")
// Mỗi thùng một mã DUY NHẤT -> không bao giờ trùng topic giữa mô phỏng và thiết bị thật.
// Ghi đè bằng build_flags trong platformio.ini: -D BIN_ID=\"BIN_REAL_002\"
#ifndef RUN_ON_WOKWI
#define RUN_ON_WOKWI 1                 // 1 = chạy trên Wokwi | 0 = nạp vào ESP32 thật
#endif
#if RUN_ON_WOKWI
  #define DEVICE_SOURCE "wokwi"
  #define DEVICE_SIMULATED true
  #ifndef BIN_ID
  #define BIN_ID "BIN_WOKWI_001"
  #endif
#else
  #define DEVICE_SOURCE "esp32"
  #define DEVICE_SIMULATED false
  #ifndef BIN_ID
  #define BIN_ID "BIN_REAL_001"
  #endif
#endif
#define FW_VERSION "5.0.0"

// ---------------- MQTT ---------------------------------------------------
#define TOPIC_ROOT        "smartbin"    // smartbin/<BIN_ID>/telemetry | availability | cmd | response
#ifndef LOCAL_DEMO
#define LOCAL_DEMO RUN_ON_WOKWI
#endif
#ifndef MQTT_PORT                      // ghi đè được bằng build_flags hoặc trước khi include config.h
#if LOCAL_DEMO
#define MQTT_PORT 1883                 // broker local trên máy demo, không TLS
#else
#define MQTT_PORT 8883                 // MQTT over TLS (EMQX Serverless, HiveMQ... đều dùng 8883)
#endif
#endif
#ifndef WIFI_POWER_SAVE
#define WIFI_POWER_SAVE (!RUN_ON_WOKWI)
#endif
#define APP_HEARTBEAT_MS 10000UL
#define AUTH_RETRY_MS 5000UL
#define AUTH_REFRESH_MS 30000UL
// Broker phát Last Will sau ~1,5 x keepalive (tính theo giờ THẬT) nếu không nhận gói nào.
// Wokwi mô phỏng chậm hơn thời gian thực (đo được ~55% trên wokwi.com): 10 s mô phỏng ≈ 18 s thật,
// nên keepalive 15 s (ngưỡng 22,5 s thật) khiến broker cloud cắt kết nối giữa chừng.
// Wokwi dùng 45 s (ngưỡng ~68 s thật); ESP32 thật giữ 15 s để báo offline nhanh.
#ifndef MQTT_KEEPALIVE_S
#if RUN_ON_WOKWI
#define MQTT_KEEPALIVE_S  45
#else
#define MQTT_KEEPALIVE_S  15
#endif
#endif
#ifndef USE_INSECURE_TLS
#define USE_INSECURE_TLS  0             // 1 = bỏ kiểm tra chứng chỉ (CHỈ để khoanh vùng lỗi)
#endif

// ---------------- Chân GPIO ----------------------------------------------
#define HAND_TRIG_PIN   5     // HC-SR04 #1 (trên đỉnh, mép trước, hướng lên) - phát hiện tay vẫy phía trên
#define HAND_ECHO_PIN   18    //   mạch thật: qua cầu chia áp 1k/2k
#define LEVEL_TRIG_PIN  19    // HC-SR04 #2 (dưới nắp, chiếu xuống) - đo mức rác
#define LEVEL_ECHO_PIN  21    //   mạch thật: qua cầu chia áp 1k/2k
#define SERVO_PIN       13    // servo nắp (SG90)
#define BUZZER_PIN      14    // buzzer active
#define LED_PIN         27    // LED đỏ cảnh báo (+ điện trở 220 ohm)
#define SHIFT_DATA_PIN  23    // 74HC595 DS
#define SHIFT_CLOCK_PIN 22    // 74HC595 SHCP
#define SHIFT_LATCH_PIN 25    // 74HC595 STCP

// ---------------- Phát hiện tay & nắp --------------------------------------
#define HAND_DIST_CM        20.0f   // <= 20 cm: có tay
#define HAND_CONFIRM_READS  2       // số lần đọc liên tiếp để xác nhận có tay
#define HAND_SENSE_MS       200     // chu kỳ đọc cảm biến tay
#define LID_HOLD_MS         3000    // hết tay liên tục 3 s mới đóng nắp
#define SERVO_OPEN_DEG      90
#define SERVO_CLOSE_DEG     0
#define REMOTE_OPEN_MS      10000   // lệnh "open_lid" từ Dashboard: giữ nắp mở 10 s

// ---------------- Đo mức rác ---------------------------------------------
// ĐO LẠI THEO THÙNG THẬT: đặt thùng rỗng, đọc distance_cm trên Serial -> LEVEL_EMPTY_CM
#define LEVEL_EMPTY_CM      40.0f   // cảm biến -> đáy thùng rỗng (0 %)
#define LEVEL_FULL_CM       5.0f    // cảm biến -> mặt rác khi đầy (100 %)
#define LEVEL_SENSE_MS      1000    // chu kỳ đo mức rác
#define LEVEL_SETTLE_MS     1000    // chờ nắp đóng ổn định trước khi đo
#define LEVEL_MAX_FAILS     5       // 5 lần đọc lỗi liên tiếp -> sensor_ok = false
#define WARN_ON_PERCENT     90      // >= 90 %: bật cảnh báo
#define WARN_OFF_PERCENT    80      // < 80 %: tắt cảnh báo (trễ 10 %)

// ---------------- Gửi dữ liệu --------------------------------------------
#define TELEMETRY_MS        60000   // gửi định kỳ 60 s khi không có gì đổi (đổi trạng thái/mức đầy thì gửi ngay);
                                    // độ sống của thiết bị đã có keep_alive 10 s -> giảm lưu lượng EMQX và database
#define MIN_PUBLISH_GAP_MS  1000    // gửi do thay đổi: tối đa 1 lần/giây
#define FILL_REPORT_STEP    5       // % đầy đổi >= 5 điểm -> gửi ngay
#define MQTT_RETRY_MS       5000    // thử nối lại MQTT mỗi 5 s
#define WIFI_RETRY_MS       10000   // chủ động gọi WiFi.reconnect() mỗi 10 s khi mất
