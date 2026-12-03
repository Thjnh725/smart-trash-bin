// =====================================================================
// secrets.example.h - MẪU. Copy thành "secrets.h" rồi điền giá trị thật.
// secrets.h nằm trong .gitignore -> KHÔNG đưa lên GitHub, KHÔNG chép vào báo cáo/slide.
// =====================================================================
#pragma once

// Wi-Fi 2.4 GHz. Mô phỏng Wokwi: giữ "Wokwi-GUEST" và mật khẩu rỗng.
#define WIFI_SSID      "Wokwi-GUEST"
#define WIFI_PASSWORD  ""

// HiveMQ Cloud > Cluster > Overview > Cluster URL (không kèm mqtts:// và :8883)
#define MQTT_BROKER    "your-cluster-id.s1.eu.hivemq.cloud"
// HiveMQ Cloud > Access Management > Credentials (tài khoản dành cho thiết bị)
#define MQTT_USERNAME  "YOUR_DEVICE_USERNAME"
#define MQTT_PASSWORD  "YOUR_DEVICE_PASSWORD"

// Mật khẩu xác thực ứng dụng, khớp DEVICE_PASSWORDS trong server.
#define DEVICE_APP_PASSWORD "YOUR_UNIQUE_APP_PASSWORD"
