# Smart Trash Bin 3D — Mô hình tương tác IoT (Three.js + MQTT)

Để kết nối với server IoT v5 dùng xác thực và lịch sử MySQL, xem [Hướng dẫn demo v5](../HUONG_DAN_DEMO.md). Cấu hình MQTT cũ vẫn dùng được với luồng Node-RED cũ khi để trống mật khẩu thiết bị.

## 1. Tóm tắt kiến trúc dự án & Phần tái sử dụng

Sau khi đọc toàn bộ dự án gốc (`README_Smart_Trash_Bin.md`, `readme.md`, `03_Firmware_ESP32`, `04_Dashboard_NodeRED`, `09_Mo_Phong_3D`, `10_Cong_Cu/mini_broker.js`, `12_Demo_Wokwi_74HC595`), kiến trúc hệ thống hiện tại gồm:

- **Thiết bị (`03_Firmware_ESP32` + `12_Demo_Wokwi_74HC595`)**: ESP32 đọc 2×HC-SR04 (phát hiện tay `GPIO 5/18`, đo mức rác `GPIO 19/21`), điều khiển servo SG90 (`GPIO 13`), LED cảnh báo (`GPIO 27`), buzzer (`GPIO 14`), và thanh 8 LED qua IC dịch thanh ghi 74HC595 (`DS=23, SHCP=22, STCP=25`).
- **Broker MQTT**: HiveMQ Cloud (`8883` TCP TLS / `8884` WSS) hoặc `10_Cong_Cu/mini_broker.js` (`1883` TCP / `8083` WebSocket `/mqtt`).
- **Middleware & Dashboard (`04_Dashboard_NodeRED`)**: Nhận `smartbin/<id>/telemetry` và `availability`, phát lệnh non-retained qua `smartbin/<id>/cmd` và nhận `smartbin/<id>/response`.
- **Mô phỏng 3D hiện có (`09_Mo_Phong_3D` và bản nâng cấp tại `3D/`)**:
  - **Tái sử dụng & đồng bộ từ dự án**: hợp đồng 4 topic MQTT, schema telemetry (`fill_level`, `distance_cm`, `lid_status`, `hand_detected`, `warning`, `sensor_ok`, `rssi`, `uptime_s`, `ts`, `seq`, `fw`, `source: "sim3d"`, `simulated: true`), định dạng `response` (`bin_id`, `req_id`, `cmd`, `ok`, `detail`), toàn bộ tham số thuật toán từ `config.h` / `smartbin_logic.h` và ánh xạ GPIO từ `config.h` + `12_Demo_Wokwi_74HC595/sketch.ino`.
  - **Nâng cấp tại `3D/`**: dựng mô hình kỹ thuật chi tiết từng linh kiện (bản lề sau, servo SG90 + thanh đẩy, 2×HC-SR04, ESP32, 74HC595, thanh 8 LED Q0..Q5 xanh / Q6..Q7 đỏ, LED cảnh báo, buzzer, nguồn 5V, dây dẫn phân màu), bổ sung chế độ mặt cắt / trong suốt / tách linh kiện (exploded view), chỉnh thông số vật lý tập trung, và tách vai trò **Thiết bị mô phỏng** vs **Digital Twin** dùng dependency cục bộ qua `npm` (không phụ thuộc CDN).

> **Lưu ý tài liệu giảng viên (`esp32-74hc595-mqtt.html`) & phạm vi CAD:**
> - Theo `readme.md` ở thư mục gốc, tệp `esp32-74hc595-mqtt.html` của giảng viên mới chỉ thấy trên OneDrive ở trạng thái Loading và **chưa có trong repository cục bộ để đọc**. Vì vậy phần gộp 74HC595 với firmware MQTT trong tài liệu này được đối chiếu từ `03_Firmware_ESP32` và `12_Demo_Wokwi_74HC595`, không tuyên bố đã xác nhận đúng file chưa đọc được.
> - Đây là **mô hình 3D minh họa kỹ thuật** phục vụ trình diễn nguyên lý, kiểm tra bố cục linh kiện và thử nghiệm MQTT/Digital Twin — **không phải bản vẽ chế tạo CAD** và không xuất dữ liệu in 3D / gia công CNC.

---

## 2. Cấu trúc mã nguồn

```text
3D/
├── index.html                           # Trang chính tiếng Việt
├── package.json                         # Dependency cục bộ: three, mqtt, vite, vitest
├── vite.config.js                       # Cấu hình Vite & Vitest
├── readme.md                            # Tài liệu hướng dẫn, ánh xạ GPIO, kịch bản demo
├── src/
│   ├── main.js                          # Khởi tạo ứng dụng, vòng lặp animation & điều phối MQTT
│   ├── style.css                        # Giao diện tiếng Việt tối ưu laptop, responsive
│   ├── config/
│   │   └── binConfig.js                 # Cấu hình tập trung (kích thước cm, vị trí cảm biến, hiệu chuẩn, GPIO)
│   ├── sim/
│   │   └── binStateMachine.js           # Máy trạng thái thuật toán khớp config.h & smartbin_logic.h
│   ├── mqtt/
│   │   └── mqttClient.js                # Client MQTT WebSocket (ws/wss), Thiết bị mô phỏng vs Digital Twin
│   ├── scene/
│   │   ├── sceneManager.js              # Scene, Camera, Lighting, OrbitControls, CSS2DRenderer, dispose
│   │   └── binModel.js                  # Mô hình 3D hình học thùng rác, bản lề, SG90, 2×HC-SR04, ESP32, 74HC595, dây
│   └── ui/
│       └── dashboard.js                 # Giao diện tiếng Việt, thẻ trạng thái, nút điều khiển, nhật ký sự kiện
└── tests/
    ├── binStateMachine.test.js          # Unit test thuật toán cảm biến, nắp, lọc trung vị, hysteresis, lỗi
    ├── mqttClient.test.js               # Unit test hợp đồng MQTT, Last Will, non-retained cmd, chặn trùng ID
    └── integrationBrokerNodeRed.test.js # Integration test qua WebSocket với mini_broker.js & Function node Node-RED
```

---

## 3. Cài đặt, Chạy và Build

Tất cả thư viện (`three`, `mqtt`, `vite`, `vitest`) được cài cục bộ qua `npm`, chạy hoàn toàn offline ở chế độ **Mô phỏng cục bộ**.

```bash
# 1. Cài đặt dependency
npm install

# 2. Chạy demo phát triển (mặc định http://localhost:5173)
npm run dev

# 3. Chạy kiểm thử tự động (Vitest)
npm test

# 4. Build bản production (thư mục dist/)
npm run build

# 5. Xem trước bản đã build
npm run preview
```

**Nếu chạy thử MQTT cục bộ với hệ thống của nhóm:**
1. Chạy broker cục bộ ở thư mục gốc: `node ../10_Cong_Cu/mini_broker.js` (mở WebSocket tại `ws://127.0.0.1:8083/mqtt` và TCP `:1883`).
2. Trong tab **MQTT** của giao diện 3D, bấm **Mẫu Broker cục bộ (:8083)**, chọn vai trò **MQTT — Thiết bị mô phỏng** (mã `BIN001`), rồi bấm **Kết nối MQTT**.
3. Có thể chạy song song Node-RED với `04_Dashboard_NodeRED/flows_smartbin_local.json` để quan sát đồng bộ hai chiều trên Dashboard `/ui`.

---

## 4. Bảng ánh xạ linh kiện 3D với GPIO trong firmware

Đối chiếu trực tiếp từ `03_Firmware_ESP32/ArduinoIDE_Wokwi/smartbin_node/config.h` và `12_Demo_Wokwi_74HC595/sketch.ino` + `diagram.json`:

| Linh kiện 3D trong mô hình | Giao tiếp | Chân ESP32 / 74HC595 | Màu dây trong 3D |
|---|---|---|---|
| **HC-SR04 #1 Phát hiện tay** (trên đỉnh, mép trước, hướng lên) | Ultrasonic | `TRIG: GPIO 5` \| `ECHO: GPIO 18` (mạch thật qua chia áp 1kΩ/2kΩ) | Xanh dương |
| **HC-SR04 #2 Đo mức rác** (mặt dưới nắp lật) | Ultrasonic | `TRIG: GPIO 19` \| `ECHO: GPIO 21` (mạch thật qua chia áp 1kΩ/2kΩ) | Xanh lá |
| **Servo SG90** (giá đỡ cạnh bản lề sau-phải) | PWM 50 Hz | `PWM: GPIO 13` \| `VCC: 5V riêng` \| `GND chung` | Vàng (PWM) |
| **IC 74HC595N** (bảng mạch hông phải) | Shift Register | `DS: GPIO 23` \| `SHCP: GPIO 22` \| `STCP: GPIO 25` \| `OE: GND` \| `MR: 3V3` | Tím |
| **Thanh 8 LED mức đầy** (mặt trước trên) | Ngõ ra 74HC595 | `Q0..Q5` (xanh lá), `Q6..Q7` (đỏ) qua điện trở 1 kΩ (`ceil(fill * 8 / 100)`) | Tím |
| **LED đỏ cảnh báo** (mặt trước trên) | Digital Out | `GPIO 27` (bật `≥ 90%`, tắt `< 80%`) | Cam |
| **Còi Buzzer** (mặt trước trên) | Digital / PWM | `GPIO 14` | Cam |
| **Khối nguồn 5V DC & 3.3V** (bảng mạch hông phải) | Power Rail | `5V` → VIN ESP32, Servo, 2×HC-SR04 \| `3.3V` → 74HC595 | Đỏ (+5V), Đen (GND) |

---

## 5. Sơ đồ luồng dữ liệu (Mô phỏng cục bộ / MQTT / Digital Twin)

```mermaid
flowchart LR
  UI["Giao diện tiếng Việt (dashboard.js)"] -->|Thao tác / Cấu hình| SM["SmartBinStateMachine"]
  SM -->|Snapshot| M3D["SmartBinModel (Three.js 3D)"]
  SM -->|Sự kiện| LOG["Nhật ký thời gian thực"]

  subgraph MQTT_SIM["MQTT — Thiết bị mô phỏng (vd: BIN001)"]
    SM -->|Telemetry retained (10s / đổi trạng thái)| PUB_T["smartbin/<id>/telemetry"]
    SM -->|Last Will 'offline' / 'online'| PUB_A["smartbin/<id>/availability"]
    SUB_C["smartbin/<id>/cmd (ping / open_lid / close_lid)"] -->|parseCommandPayload| SM
    SM -->|Phản hồi non-retained + req_id| PUB_R["smartbin/<id>/response"]
  end

  subgraph MQTT_TWIN["MQTT — Digital Twin (vd: BIN_WOKWI_001 / BIN_REAL_001)"]
    DEV_T["smartbin/<id>/telemetry (từ ESP32/Wokwi)"] -->|applyExternalTelemetry| SM
    DEV_A["smartbin/<id>/availability"] --> UI
    UI -->|Lệnh non-retained + req_id| CMD_OUT["smartbin/<id>/cmd"]
    DEV_R["smartbin/<id>/response"] --> LOG
  end
```

---

## 6. Danh sách giả định về kích thước và cơ cấu

1. **Tài liệu `esp32-74hc595-mqtt.html`**: chưa có trong thư mục dự án cục bộ (theo `readme.md` gốc chỉ mới thấy tên trên OneDrive ở trạng thái Loading). Việc gộp các chân `74HC595` (`23/22/25`) từ `12_Demo_Wokwi_74HC595` với firmware MQTT (`03_Firmware_ESP32`) là giả định hợp nhất khi chưa đối chiếu được tệp gốc của giảng viên.
2. **Kích thước thùng mặc định (giả định cơ khí)**: `26 × 26 × 45 cm` (thành dày `0.45 cm`, nắp dày `1.6 cm`, gờ nắp `0.6 cm`), đặt tương thích với hiệu chuẩn thuật toán trong `config.h` (`LEVEL_EMPTY_CM = 40 cm`, `LEVEL_FULL_CM = 5 cm`).
3. **Vị trí HC-SR04 #1 (phát hiện tay)**: gắn **trên đỉnh thùng**, trên vành cố định nhô ra trước mép nắp khoảng `2.6 cm`, mắt cảm biến **hướng thẳng lên** (`+Y`), giống thùng rác cảm ứng thương mại: người dùng vẫy tay phía trên mép trước thùng, cách `≤ 20 cm`. Không gắn lên tấm nắp (nắp lật sẽ kéo cảm biến quay theo) và không gắn sau bản lề (nắp mở `90°` đứng sát chùm sóng, dội sóng làm cảm biến tưởng còn tay). Nắp lật về phía sau nên chùm sóng phía trước luôn thông. Vị trí là giả định cơ khí, chỉnh được trong tab Cấu hình.
4. **Vị trí HC-SR04 #2 (đo mức rác)**: gắn mặt dưới nắp lật, hướng `-Y` chiếu thẳng xuống khoang chứa khi nắp đóng ổn định `≥ 1 giây`.
5. **Cơ cấu truyền động Servo SG90**: đặt tại giá đỡ sau-phải gần trục bản lề `(y = H, z = -D/2)`, truyền động qua tay đòn và thanh đẩy minh họa; không phải bản vẽ chế tạo CAD.

---

## 7. Kịch bản Demo (3–5 phút)

1. **Phút 0:00 – 0:50 | Giới thiệu tổng quan & các chế độ quan sát**
   - Mở `npm run dev` (mặc định chạy **Mô phỏng cục bộ**, không cần Internet/CDN/broker).
   - Xoay/zoom bằng chuột, chuyển nhanh góc nhìn **Mặc định → Phối cảnh → Trước → Bên → Trên**.
   - Bật **Trong suốt** và **Mặt cắt** để nhìn khoang rác và cảm biến dưới nắp; bật **Tách linh kiện (Exploded View)** để chỉ rõ ESP32, 74HC595N, nguồn 5V, Servo SG90, 2×HC-SR04, nhãn GPIO và chú giải dây dẫn phân màu.
2. **Phút 0:50 – 1:50 | Nguyên lý cảm biến tay & khóa an toàn**
   - Tắt **Tách linh kiện**, chuyển về **Mặc định**.
   - Bấm **Đưa tay tới**: bàn tay 3D hạ xuống cách HC-SR04 trên đỉnh `14 cm` (`≤ 20 cm`); qua 2 mẫu liên tiếp (`400 ms`), nắp mở lên `90°` đồng bộ với Servo SG90.
   - Bấm **Đóng nắp** khi tay vẫn đang trước cảm biến → hệ thống **từ chối đóng nắp** để đảm bảo an toàn và ghi nhật ký.
   - Bấm **Rời tay** → sau `3 giây` không có người, nắp tự động đóng về `0°`.
3. **Phút 1:50 – 3:10 | Chu kỳ đo mức rác, lọc trung vị, thanh 8 LED & Hysteresis**
   - Bấm **Mở nắp**, sau đó bấm **Thêm rác (+15%)** nhiều lần → túi rác rơi vào khoang, mực rác vật lý tăng nhưng số đo & thanh 8 LED vẫn giữ nguyên (`Tạm dừng đo khi nắp đang mở`).
   - Bấm **Đóng nắp** → sau khi đóng ổn định `≥ 1 giây` và đủ cửa sổ lọc trung vị, số đo & thanh 8 LED mới cập nhật (`50%` → `4/8 LED` xanh).
   - Bấm **Làm đầy 95%** → thanh 8 LED sáng đủ `8/8` (`6 xanh + 2 đỏ`), LED đỏ cảnh báo và vòng sóng Buzzer kích hoạt (`≥ 90%`).
   - Vào tab **Thông số**, thử đổi kích thước thùng hoặc hiệu chuẩn rỗng/đầy rồi bấm **Áp dụng cấu hình**.
4. **Phút 3:10 – 4:30 | Lỗi cảm biến & Kết nối MQTT / Digital Twin**
   - Bấm **Lỗi cảm biến** → HC-SR04 đo mức rác báo đỏ, thanh 8 LED nhấp nháy báo lỗi, cảm biến tay vẫn hoạt động. Bấm **Khôi phục**, rồi **Thu gom (0%)**.
   - Chuyển sang tab **MQTT**, thử kết nối với `mini_broker.js` (`ws://127.0.0.1:8083/mqtt`) ở vai trò **Thiết bị mô phỏng (`BIN001`)** để đồng bộ với Node-RED Dashboard, thử **Mất kết nối** (Last Will) và **Khôi phục**, hoặc giới thiệu chế độ **Digital Twin** theo dõi `BIN_WOKWI_001` / `BIN_REAL_001`.

---

## 8. Trạng thái kiểm thử

- **Đã kiểm thử tự động (`npm test`):**
  - `tests/binStateMachine.test.js`: kiểm thử quy đổi `0%/50%/95%` sang `0/4/8` LED, lọc trung vị 5 mẫu, mở nắp qua 2 mẫu `≤ 20 cm`, đóng sau `3s` rời tay, từ chối đóng nắp khi còn tay, khóa đo khi nắp mở và đo sau ổn định `≥ 1s`, hysteresis `90%/80%`, trạng thái lỗi cảm biến và đọc payload schema ESP32/Wokwi.
  - `tests/mqttClient.test.js`: kiểm thử validate `ws://`/`wss://`, 4 topic `smartbin/<id>/*`, parse cả lệnh `"ping"` lẫn JSON, chặn Thiết bị mô phỏng dùng trùng ID `BIN_REAL_*`/`BIN_WOKWI_*`, không giả lập kết nối thành công khi broker lỗi, Last Will trên Thiết bị mô phỏng, `retain: false` + `req_id` cho `cmd`, và khóa cứng Digital Twin không được phát telemetry/availability.
  - `tests/integrationBrokerNodeRed.test.js`: kiểm thử tích hợp hai chiều qua WebSocket thật với `10_Cong_Cu/mini_broker.js` giữa Thiết bị mô phỏng, Digital Twin và các Function node thật của `04_Dashboard_NodeRED` (`f_telemetry.js`, `f_availability.js`, `f_response.js`, `f_render.js`), gồm cả kiểm tra Last Will `offline` khi mất kết nối đột ngột.
- **Đã kiểm thử build (`npm run build`):**
  - Đóng gói thành công bản production trong `dist/`.
- **Chưa kiểm thử trong môi trường thực địa phiên này:**
  - Chưa mở giao diện WebGL trực tiếp trên trình duyệt có người dùng thao tác chuột/OrbitControls (môi trường CLI không chạy Playwright/Chromium trong phiên này).
  - Chưa kết nối tới HiveMQ Cloud (`wss://...:8884/mqtt`) hoặc board ESP32/Wokwi thật bên ngoài.
  - Hướng dẫn xác nhận thủ công: chạy `npm run dev`, mở trình duyệt kiểm tra xoay/zoom OrbitControls, các góc nhìn, chế độ Trong suốt/Mặt cắt/Tách linh kiện, và kết nối `node ../10_Cong_Cu/mini_broker.js` hoặc HiveMQ Cloud khi có tài khoản.
