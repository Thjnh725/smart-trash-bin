// =====================================================================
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
