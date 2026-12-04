// =====================================================================
// secrets.example.h - MẪU. Copy thành "secrets.h" rồi điền giá trị thật.
// secrets.h nằm trong .gitignore -> KHÔNG đưa lên GitHub, KHÔNG chép vào báo cáo/slide.
// Dùng cho mọi broker MQTT Cloud có TLS (EMQX Cloud Serverless, HiveMQ...): chỉ đổi giá trị.
// =====================================================================
#pragma once

// Wi-Fi 2.4 GHz. Mô phỏng Wokwi: giữ "Wokwi-GUEST" và mật khẩu rỗng.
#define WIFI_SSID      "Wokwi-GUEST"
#define WIFI_PASSWORD  ""

// Tên máy broker, KHÔNG kèm mqtts:// và :8883 (ESP32 gửi tên này làm SNI - EMQX bắt buộc).
// EMQX Cloud: Deployment > Overview > Connection Information > Address, dạng xxxxxxxx.ala.<vùng>.emqxsl.com
#define MQTT_BROKER    "your-deployment.ala.region.emqxsl.com"
// Tài khoản MQTT dành cho THIẾT BỊ (EMQX: Access Control > Authentication).
// ESP32 thật dùng tài khoản riêng; KHÔNG dùng tài khoản của server.
#define MQTT_USERNAME  "YOUR_DEVICE_USERNAME"
#define MQTT_PASSWORD  "YOUR_DEVICE_PASSWORD"

// Mật khẩu xác thực ứng dụng, khớp DEVICE_PASSWORDS trong server.
#define DEVICE_APP_PASSWORD "YOUR_UNIQUE_APP_PASSWORD"
