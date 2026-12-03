# SMART TRASH BIN – Thùng rác thông minh (v2: có mô phỏng 3D)

Thùng rác tự mở nắp, đo mức đầy, cảnh báo khi cần thu gom; giám sát nhiều thùng qua MQTT + Node-RED; mô phỏng 3D ba thùng có dữ liệu MQTT thật.

> **Tình trạng kiểm thử (31/10/2026):** đã chạy thật trên laptop nhóm gồm mô phỏng 3D, broker cục bộ, Node-RED 5.0.9 và Dashboard (ảnh trong `11_Kiem_Thu_Tu_Dong/ket_qua`). **Chưa kiểm thử:** ESP32 thật, Wokwi, HiveMQ Cloud, MQTTX. Chi tiết xem `05_Kiem_Thu`.

---

Xem [Hướng dẫn demo v5 trên VS Code](HUONG_DAN_DEMO.md) để chạy firmware MQTT + 74HC595, server xác thực và dashboard MySQL. Nội dung dưới đây mô tả luồng Node-RED v2.

## 1. Tổng quan

| Thành phần | Công nghệ | Thư mục |
|---|---|---|
| Thiết bị | ESP32 + 2 × HC-SR04 + servo SG90 + LED + buzzer, firmware v4 | `03_Firmware_ESP32` |
| Mô phỏng phần cứng | Wokwi (`diagram.json`) | `03_Firmware_ESP32/ArduinoIDE_Wokwi/smartbin_node` |
| Mô phỏng 3D | Three.js r160 + MQTT over WebSocket (client tự viết) | `09_Mo_Phong_3D` |
| Broker chính | HiveMQ Cloud (TLS 8883, WSS 8884) | — |
| Broker dự phòng | `mini_broker.js` (Node.js, không cần cài thư viện) | `10_Cong_Cu` |
| Middleware + Dashboard | Node-RED + node-red-dashboard | `04_Dashboard_NodeRED` |

## 2. Kiến trúc

```
ESP32 thật (BIN_REAL_001) ─┐  Wi-Fi, MQTT/TLS :8883
Wokwi (BIN_WOKWI_001) ─────┤
Mô phỏng 3D (BIN001..003) ─┘  trình duyệt, MQTT/WSS :8884
            │
            ▼
   HiveMQ Cloud  (hoặc mini_broker.js :1883 / :8083 khi không có Internet)
            │
            ▼
   Node-RED  ── xử lý trạng thái, cảnh báo, mất kết nối, lệnh, phục vụ /sim3d
            │
            ▼
   Dashboard /ui  ── giám sát · cần thu gom · Mở/Đóng nắp · Ping
```

### Hợp đồng MQTT (mọi thành phần dùng chung)

| Topic | Chiều | Payload | QoS | Retained |
|---|---|---|---|---|
| `smartbin/<id>/telemetry` | thùng → Node-RED | JSON (bên dưới) | 0 | có |
| `smartbin/<id>/availability` | thùng → Node-RED | `online` / `offline` (Last Will) | 1 | có |
| `smartbin/<id>/cmd` | Node-RED → thùng | `ping` hoặc `{"cmd":"ping\|open_lid\|close_lid","req_id":"..."}` | 1 | **không** |
| `smartbin/<id>/response` | thùng → Node-RED | `{"bin_id","req_id","cmd","ok","detail"}` | 1 | không |

```json
{"bin_id":"BIN002","fill_level":95,"distance_cm":6.8,"lid_status":"closed","hand_detected":false,
 "warning":true,"sensor_ok":true,"rssi":null,"uptime_s":14,"ts":1793423343,"seq":3,
 "fw":"sim3d-1.0","source":"sim3d","simulated":true}
```

**Mã thùng:** `BIN001`–`BIN003` = mô phỏng 3D · `BIN_REAL_001` = ESP32 thật · `BIN_WOKWI_001` = Wokwi.
**Chống vòng lặp:** thiết bị chỉ subscribe `cmd` của chính nó; Node-RED không publish telemetry; lệnh không retained.

## 3. Cấu trúc thư mục

```
Smart_Trash_Bin_Final_Project/
├── README_Smart_Trash_Bin.md        <- file này
├── .env.example                     <- danh sách cấu hình cần điền (không chứa mật khẩu thật)
├── 01_Phan_Tich/                    <- phân tích hiện trạng, thiết kế v2
├── 02_So_Do/                        <- sơ đồ PNG/SVG + mã nguồn Mermaid (src/)
├── 03_Firmware_ESP32/
│   ├── ArduinoIDE_Wokwi/smartbin_node/   <- .ino, config.h, secrets.h, diagram.json, libraries.txt
│   └── PlatformIO/                       <- cùng mã, kèm test_logic_native.cpp
├── 04_Dashboard_NodeRED/
│   ├── flows_smartbin.json          <- bản HiveMQ Cloud
│   ├── flows_smartbin_local.json    <- bản broker cục bộ
│   ├── cai_dat_node_red.bat         <- cài Node-RED + dashboard
│   ├── functions/                   <- mã các Function node + template Dashboard
│   ├── build/build_flows.js         <- ghép functions/ + trang 3D -> flows*.json
│   └── test/test_functions.js       <- 39 test
├── 05_Kiem_Thu/                     <- Test plan + test cases (.md, .xlsx)
├── 06_Bao_Cao/                      <- Bao_Cao_Do_An_Smart_Trash_Bin.docx (+ src sinh file)
├── 07_Slide_Thuyet_Trinh/           <- Slide .pptx, Lời thuyết trình .docx
├── 08_Kich_Ban_Demo/                <- Kich_Ban_Demo_Smart_Trash_Bin.docx
├── 09_Mo_Phong_3D/                  <- index.html (chạy ngay) + src/ + build.mjs
├── 10_Cong_Cu/                      <- mini_broker.js, chay_broker_cuc_bo.bat
└── 11_Kiem_Thu_Tu_Dong/             <- e2e_local_test.mjs + ket_qua/ (ảnh, JSON)
```

## 4. Cài đặt (Windows)

1. Node.js LTS (nếu chưa có): `winget install OpenJS.NodeJS.LTS`.
2. Node-RED + Dashboard: bấm đúp `04_Dashboard_NodeRED\cai_dat_node_red.bat` (cài Node-RED, node-red-dashboard, chép flow HiveMQ, mở Node-RED).
3. Arduino IDE (ESP32 core + thư viện **ESP32Servo**, **PubSubClient**) hoặc VS Code + PlatformIO.
4. MQTTX (tùy chọn, để kiểm tra).

## 5. Cấu hình HiveMQ Cloud

1. console.hivemq.cloud → tạo cluster Serverless → chép **Cluster URL** (dạng `xxxx.s1.eu.hivemq.cloud`).
2. *Access Management* → tạo 3 tài khoản: `esp32`, `dashboard`, `sim3d`.
3. Cổng: **8883** (MQTT TLS – ESP32, Node-RED, MQTTX), **8884** (WebSocket TLS – trình duyệt, đường dẫn `/mqtt`).
   Trình duyệt **không** dùng được 8883.

## 6. Chạy ESP32 (mạch thật)

1. Chép `secrets.example.h` thành `secrets.h`, điền Wi-Fi 2.4 GHz, Cluster URL, tài khoản `esp32`.
2. `config.h`: đặt `#define RUN_ON_WOKWI 0` (Arduino IDE) hoặc chọn env `bin_real_001` (PlatformIO).
3. Nạp, mở Serial 115200. Mong đợi: `[WiFi] connected` → `[MQTT] connected` → `[MQTT] telemetry ... OK`.
4. Đo lại `LEVEL_EMPTY_CM` theo thùng thật (đặt thùng rỗng, đọc `distance_cm`).
5. Mạch thật: chân ECHO 5 V qua cầu chia áp 1 kΩ/2 kΩ; servo dùng nguồn 5 V riêng, nối chung GND.

> Firmware chưa được biên dịch bằng toolchain ESP32 trong đợt này (chỉ kiểm tra cú pháp với thư viện giả lập + 56 test logic). Nếu Arduino IDE báo lỗi, gửi log cho nhóm sửa.

## 7. Chạy Wokwi

1. wokwi.com → New project → ESP32. Chép `smartbin_node.ino`, `config.h`, `secrets.h`, `root_ca.h`, `smartbin_logic.h`, `diagram.json`, `libraries.txt`.
2. `RUN_ON_WOKWI 1` (mặc định) → mã thùng `BIN_WOKWI_001`; Wi-Fi giữ `Wokwi-GUEST`, mật khẩu rỗng.
3. Start. HC-SR04 #1 kéo ≤ 20 cm → mở nắp. HC-SR04 #2: 40 cm = 0 %, 8,5 cm = 90 %, 5 cm = 100 %.
4. Nếu Serial báo lỗi TLS: thử `USE_INSECURE_TLS 1` **chỉ để khoanh vùng lỗi**.

Wokwi mô phỏng **phần cứng + firmware**. Mô phỏng 3D là thành phần khác, mô phỏng **môi trường thùng rác** và là 3 MQTT client. Hai bên gặp nhau qua broker: thùng Wokwi hiện trên Dashboard và hiện thành thùng tím (digital twin) trong cảnh 3D.

## 8. Chạy Node-RED và Dashboard

**Chế độ HiveMQ Cloud:** Node-RED → Menu → Import → chọn `flows_smartbin.json` → nhấp đúp node "telemetry các thùng" → bút chì cạnh Server → Server = Cluster URL, cổng 8883, TLS bật; tab Security → tài khoản `dashboard` → Update → Done → **Deploy**.

**Chế độ cục bộ:** chạy `10_Cong_Cu\chay_broker_cuc_bo.bat` → Import `flows_smartbin_local.json` → Deploy.

- Editor: http://127.0.0.1:1880 · Dashboard: http://127.0.0.1:1880/ui · Mô phỏng 3D: http://127.0.0.1:1880/sim3d
- Sửa logic: sửa `functions/*.js` → `node build/build_flows.js` → import lại.

## 9. Chạy mô phỏng 3D

Mở một trong ba địa chỉ:
- `http://127.0.0.1:1880/sim3d` (Node-RED phục vụ)
- `http://127.0.0.1:8083/` (broker cục bộ phục vụ)
- bấm đúp `09_Mo_Phong_3D\index.html`

Chọn broker:
- HiveMQ: `wss://<Cluster URL>:8884/mqtt` + tài khoản `sim3d`
- Cục bộ: `ws://127.0.0.1:8083/mqtt`

Bấm **Kết nối** → "3/3 thùng đã kết nối". Nút: Approach Bin, Add Trash (+10 %), Open/Close Lid, Simulate Full (95 %), Reset Bin, Simulate Offline/Reconnect, Lỗi cảm biến, thanh mức rác. Cần Internet để tải Three.js; không có thì trang vẫn chạy logic + MQTT, chỉ không vẽ 3D.

Sửa mã: `09_Mo_Phong_3D/src/*.js` → `node build.mjs` → `node ../04_Dashboard_NodeRED/build/build_flows.js`.

## 10. Kiểm thử

```
cd 03_Firmware_ESP32
g++ -std=c++17 -I ArduinoIDE_Wokwi/smartbin_node PlatformIO/test/test_logic_native.cpp -o t && ./t   # 56 PASS
cd ..
node 04_Dashboard_NodeRED/test/test_functions.js                                                      # 39 PASS
npm i -g playwright && npx playwright install chromium
node 11_Kiem_Thu_Tu_Dong/e2e_local_test.mjs                                                           # 20 PASS
```

Test case đầy đủ: `05_Kiem_Thu/Test_Plan_Test_Cases_Smart_Trash_Bin.xlsx`.

## 11. Xử lý sự cố

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Node MQTT "connecting" mãi | Server còn `your-cluster-id...`, sai tài khoản, chưa bật TLS | Nhập Cluster URL, cổng 8883, TLS, tài khoản → Deploy |
| Dashboard 0 thùng | Chưa có thiết bị nào gửi; thiết bị dùng broker khác | Mở mô phỏng 3D, bấm Kết nối; kiểm tra cùng broker |
| "Chưa có thùng nào để ping" | Chưa nhận telemetry | Như trên |
| 3D báo "mã 1006" | Sai URL/cổng; dùng 8883 trong trình duyệt | HiveMQ: `wss://...:8884/mqtt`; cục bộ: `ws://127.0.0.1:8083/mqtt` |
| 3D báo "sai username/password" | Tài khoản sai | Kiểm tra trong Access Management |
| 3D không có hình | Không tải được Three.js từ cdn.jsdelivr.net | Kiểm tra Internet; logic vẫn chạy |
| ESP32 `state=-2` | Wi-Fi chặn 8883 hoặc lỗi TLS | Đổi mạng (4G), kiểm tra đồng hồ NTP, thử insecure để khoanh vùng |
| ESP32 `state=4` | Sai tài khoản thiết bị | Sửa `secrets.h` |
| Thùng 3D báo offline khi tab bị che | Trình duyệt giảm tốc tab ẩn | Đặt cửa sổ 3D và Dashboard cạnh nhau |

## 12. Bảo mật

- Không commit `secrets.h` (đã có `.gitignore`), không chép mật khẩu vào báo cáo/slide.
- Node-RED lưu mật khẩu broker trong `flows_cred.json` (mã hóa), không nằm trong `flows*.json`.
- Mô phỏng 3D chỉ lưu mật khẩu trong trình duyệt khi tích "Ghi nhớ"; nút "Xóa thông tin đã lưu" để xóa.
- `mini_broker.js` không có mật khẩu/TLS: chỉ dùng trong mạng nội bộ khi demo.
