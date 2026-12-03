# PHASE 1 – PHÂN TÍCH HIỆN TRẠNG ĐỒ ÁN SMART TRASH BIN

Ngày lập: 31/10/2026 · Người lập: nhóm (AI hỗ trợ kỹ thuật)

> Nguồn đầu vào đã đọc: `smartbin_node (2).ino` (code gốc, lưu lại tại `smartbin_node_v1_goc.ino`), sơ đồ Use Case `usecase_smartbin_nhieu_thung.png`, các yêu cầu ghi trong prompt của nhóm.
> **File kế hoạch 10 tuần (`Pasted markdown(7).md`) chưa được gửi**. Phần phân tích dưới đây dựa trên yêu cầu nhóm đã liệt kê trong prompt; cần đối chiếu lại khi có file.

---

## 1. Tổng quan đề tài (Project Overview)

Hệ thống gồm nhiều thùng rác, mỗi thùng có một ESP32. Thùng tự mở nắp khi có tay người đưa tới, tự đóng sau khi người dùng rời đi, tự đo mức rác bên trong và cảnh báo tại chỗ (LED + còi) khi mức đầy từ 90% trở lên. Mỗi thùng gửi trạng thái qua Wi-Fi tới MQTT Broker (HiveMQ Cloud). Người quản lý/lao công xem toàn bộ thùng trên một Dashboard (Node-RED), biết thùng nào cần thu gom và thùng nào mất kết nối.

## 2. Vấn đề cần giải quyết (Problem Statement)

- Thùng rác công cộng phải mở nắp bằng tay → mất vệ sinh, người dùng ngại chạm.
- Lao công không biết thùng nào đã đầy → hoặc đi kiểm tra tất cả (tốn công), hoặc để rác tràn (mất vệ sinh, mùi).
- Khi có nhiều thùng ở nhiều vị trí, cần một nơi tập trung để giám sát.

## 3. Mục tiêu (Objectives)

| # | Mục tiêu | Tiêu chí đo |
|---|---|---|
| O1 | Mở nắp không chạm | Nắp mở khi vật cản ≤ 20 cm trước cảm biến ngoài |
| O2 | Tự đóng nắp an toàn | Nắp chỉ đóng khi không còn tay ≥ 3 s |
| O3 | Đo mức rác theo % | Fill level 0–100% từ khoảng cách HC-SR04 trong thùng |
| O4 | Cảnh báo tại chỗ | LED nháy + còi bíp khi fill ≥ 90% |
| O5 | Giám sát từ xa | Dữ liệu lên HiveMQ Cloud qua MQTT/TLS, hiện trên Dashboard |
| O6 | Nhiều thùng | Mỗi thùng một `bin_id` (BIN001, BIN002…), Dashboard phân biệt được |
| O7 | Phát hiện mất kết nối | Dashboard báo offline (Last Will + quá hạn heartbeat) |

## 4. Phạm vi (Scope)

**Trong phạm vi:** firmware ESP32; mô phỏng Wokwi; MQTT trên HiveMQ Cloud; kiểm tra bằng MQTTX; Dashboard Node-RED; thùng ảo (simulator) để minh họa nhiều thùng khi chỉ có 1 ESP32; báo cáo, slide, demo.

**Ngoài phạm vi:** app di động, cơ sở dữ liệu lịch sử dài hạn, tối ưu tuyến thu gom, phân loại rác, nguồn pin/năng lượng mặt trời, vỏ thùng cơ khí hoàn chỉnh.

## 5. Phân tích code hiện tại (`smartbin_node (2).ino`)

### 5.1. Đã có trong code

| Chức năng | Cách làm trong code gốc | Đánh giá |
|---|---|---|
| Phát hiện tay | HC-SR04 (TRIG 5, ECHO 18), ≤ 20 cm | Tốt, có timeout `pulseIn` 30 ms |
| Mở/đóng nắp | Servo GPIO13, 0°/90°, giữ mở 2 s sau khi hết tay | Tốt, chỉ ghi servo khi đổi trạng thái; timer được reset liên tục khi tay còn ở đó → không đóng khi tay còn gần |
| Báo đầy | Cảm biến IR GPIO19, LOW liên tục 1,5 s = đầy | Chỉ nhị phân (đầy/không), **không có %** |
| Cảnh báo tại chỗ | LED GPIO27 nháy 0,5 s, buzzer GPIO14 bíp 0,2 s/2 s | Tốt, không dùng `delay()` |
| Wi-Fi | `WiFi.begin`, `setAutoReconnect` | Chạy được; không log trạng thái |
| MQTT | PubSubClient, `broker.hivemq.com:1883` (broker công cộng, **không mã hóa, không xác thực**) | Có, nhưng không khớp HiveMQ Cloud của nhóm (8883 + TLS + user/pass) |
| Last Will | `online = 0` retained | Tốt, đúng ý tưởng "phát hiện mất kết nối" |
| Nhiều thùng | `BIN_ID` + topic `ROOT/<ID>/...` | Có cơ chế, nhưng ID dạng "01" |
| Không treo | Lập lịch bằng `millis()` | Tốt |

### 5.2. Lỗi / rủi ro kỹ thuật phát hiện

| # | Vấn đề | Mức độ | Hướng xử lý |
|---|---|---|---|
| B1 | Không có đo mức rác theo % → không đáp ứng yêu cầu ngưỡng 90% | **Cao** | Thêm HC-SR04 thứ hai gắn dưới nắp, tính % (nhóm đã chọn phương án 2 HC-SR04) |
| B2 | Broker công cộng 1883: ai cũng đọc/ghi được topic | Cao | Chuyển sang HiveMQ Cloud 8883 TLS + username/password |
| B3 | Client ID ngẫu nhiên mỗi lần nối lại | Thấp | Dùng `bin_id` + MAC (cố định, không trùng) |
| B4 | Không subscribe gì → không có chiều Dashboard → thiết bị | Thấp | Thêm topic `cmd` (ping) |
| B5 | Không báo lỗi cảm biến (echo = 0 được coi là "không có tay" và gửi `dist:-1`) | Trung bình | Đếm lần đọc lỗi liên tiếp → `sensor_ok=false`, không cập nhật % bằng dữ liệu lỗi |
| B6 | Telemetry không có % đầy, thời gian, RSSI | Trung bình | Chuẩn hóa payload JSON |
| B7 | Không có lọc nhiễu cho phép đo khoảng cách | Trung bình | Trung vị 5 mẫu cho cảm biến mức rác |
| B8 | Nếu đo mức rác lúc nắp đang mở, cảm biến (gắn trên nắp) chĩa ra ngoài → số đo sai | Trung bình | Chỉ đo khi nắp đóng và đã ổn định ≥ 1 s |
| B9 | Chân ECHO của HC-SR04 ra 5 V, GPIO ESP32 chịu 3,3 V | Trung bình (phần cứng thật) | Cầu chia áp 1 kΩ/2 kΩ cho mỗi ECHO |
| B10 | Chưa có hysteresis cho cảnh báo → % dao động quanh 90 sẽ bật/tắt liên tục | Trung bình | Bật khi ≥ 90%, chỉ tắt khi < 80% |

### 5.3. Chạy thực tế hay chỉ mô phỏng?

Code gốc chạy được trên Wokwi và mạch thật về mặt logic. Rủi ro khi lên mạch thật: B9 (điện áp ECHO), servo lấy nguồn từ 5 V của board có thể gây sụt áp/reset → nên cấp 5 V riêng cho servo, nối chung GND.

## 6. Phân tích sơ đồ Use Case

| Use case | Actor | Quan hệ | Hiện thực trong thiết kế mới |
|---|---|---|---|
| Mở nắp tự động | Người dùng | «include» Phát hiện người dùng | HC-SR04 #1 + servo |
| Đóng nắp tự động | Người dùng | «include» Phát hiện người dùng | Hết tay ≥ 3 s → đóng |
| Phát hiện người dùng | (hệ thống) | được include | HC-SR04 #1, cần 2 lần đọc liên tiếp ≤ 20 cm |
| Phát hiện trạng thái đầy | (hệ thống) | được include | HC-SR04 #2 → fill % ≥ 90 |
| Cảnh báo tại chỗ (LED + buzzer) | Lao công/QL | «include» Phát hiện trạng thái đầy | LED nháy, buzzer bíp |
| Gửi trạng thái thùng qua MQTT | MQTT Broker | «include» Phát hiện trạng thái đầy | Topic `smartbin/<bin_id>/telemetry` |
| Giám sát tất cả thùng trên Dashboard | Lao công/QL | «include» Gửi trạng thái | Node-RED Dashboard |
| Xác định thùng cần thu gom | Lao công/QL | «extend» Giám sát | Bảng "Cần thu gom" (fill ≥ 90%) |
| Phát hiện thùng mất kết nối | MQTT Broker | «extend» Giám sát | LWT `availability = offline` + quá 30 s không có heartbeat |

Nhận xét: Use Case đã bao phủ đủ chức năng. Sơ đồ không có use case "Đo mức rác (%)" riêng; trong thiết kế, "Phát hiện trạng thái đầy" được hiểu là *đo mức rác và so với ngưỡng 90%*. Không cần sửa sơ đồ, chỉ cần mô tả rõ trong đặc tả use case.

## 7. Gap Analysis

| Chức năng | Yêu cầu | Hiện trạng (code gốc) | Thiếu gì | Phương án |
|---|---|---|---|---|
| Mở nắp tự động | Phát hiện tay → servo mở | Đã có trong code | Chống nhiễu 1 lần đọc | 2 lần đọc liên tiếp ≤ 20 cm |
| Đóng nắp tự động | Đóng sau thời gian, không đóng khi còn tay | Đã có (2 s) | — | Giữ logic, tăng lên 3 s, cấu hình được |
| Đo mức rác | Khoảng cách → % | Chưa có | Cảm biến + công thức + lọc | HC-SR04 #2, trung vị 5 mẫu, công thức tuyến tính |
| Cảnh báo ≥ 90% | LED + buzzer | Có, nhưng theo IR | Ngưỡng % + hysteresis | Bật ≥ 90%, tắt < 80% |
| Wi-Fi | Kết nối, tự nối lại | Đã có | Log, chủ động reconnect | Thêm theo dõi trạng thái |
| MQTT HiveMQ Cloud | TLS 8883 + user/pass | Chưa có (dùng broker công cộng 1883) | TLS, xác thực | `WiFiClientSecure` + CA ISRG Root X1 |
| Payload chuẩn | JSON đủ trường | Một phần | fill_level, warning, sensor_ok, ts | Chuẩn hóa JSON |
| Trạng thái kết nối | Online/offline | Đã có (LWT) | — | Đổi tên topic `availability`, giá trị `online/offline` |
| Nhiều thùng | ID riêng | Đã có cơ chế | Định dạng ID | `BIN001`… cấu hình theo môi trường build |
| Dashboard | Nhiều thùng, KPI, cần thu gom, offline | Chưa có | Toàn bộ | Node-RED + node-red-dashboard |
| Mô phỏng nhiều thùng | Chứng minh khi chỉ có 1 ESP32 | Chưa có | Nguồn dữ liệu thùng thứ 2, 3 | Tab "Thùng ảo" trong Node-RED (gắn nhãn rõ là giả lập) |
| Kiểm thử | Test plan, test case | Chưa có | Toàn bộ | File XLSX, cột kết quả để trống |
| Báo cáo/slide/demo | DOCX, PPTX | Chưa có | Toàn bộ | Tạo khung đầy đủ, chừa chỗ kết quả thực tế |

## 8. Yêu cầu

### 8.1. Chức năng (Functional Requirements)

| Mã | Yêu cầu |
|---|---|
| FR01 | Phát hiện vật cản (tay) ≤ 20 cm trước cảm biến ngoài, xác nhận bằng 2 lần đọc liên tiếp (chu kỳ 200 ms) |
| FR02 | Mở nắp (servo 90°) khi FR01 đúng |
| FR03 | Đóng nắp (servo 0°) khi không phát hiện tay liên tục ≥ 3 s |
| FR04 | Đo khoảng cách tới bề mặt rác mỗi 1 s khi nắp đóng, lọc trung vị 5 mẫu |
| FR05 | Tính `fill_level` (%) theo công thức mục 9 |
| FR06 | Bật cảnh báo khi `fill_level ≥ 90`, tắt khi `fill_level < 80` |
| FR07 | Khi cảnh báo: LED nháy chu kỳ 1 s, buzzer bíp 0,2 s mỗi 2 s |
| FR08 | Kết nối Wi-Fi, tự kết nối lại khi mất |
| FR09 | Kết nối HiveMQ Cloud qua MQTT/TLS 8883, tự kết nối lại mỗi 5 s khi mất |
| FR10 | Gửi telemetry JSON mỗi 10 s và ngay khi trạng thái quan trọng thay đổi |
| FR11 | Gửi `availability = online` khi kết nối; broker tự gửi `offline` (Last Will) khi thiết bị mất kết nối |
| FR12 | Nhận lệnh `ping` qua topic `cmd` và trả telemetry ngay |
| FR13 | Báo lỗi cảm biến mức rác (`sensor_ok=false`) sau 5 lần đọc lỗi liên tiếp |
| FR14 | Dashboard hiển thị: tổng số thùng, số bình thường, số đầy, số mất kết nối |
| FR15 | Dashboard hiển thị danh sách thùng: % đầy, nắp, cảnh báo, kết nối, thời gian cập nhật |
| FR16 | Dashboard liệt kê thùng cần thu gom (đang online và cảnh báo đầy) |
| FR17 | Dashboard đánh dấu mất kết nối khi nhận `offline` hoặc quá 30 s không có dữ liệu |
| FR18 | Dashboard hiện thông báo khi một thùng chuyển sang đầy hoặc mất kết nối |

### 8.2. Phi chức năng (Non-functional Requirements)

| Mã | Yêu cầu |
|---|---|
| NFR01 | Nắp phản hồi < 0,5 s sau khi tay vào vùng phát hiện (khi không đang bắt tay TLS) |
| NFR02 | Dữ liệu lên Dashboard trong ≤ 2 s ở điều kiện mạng bình thường (cần đo thực tế) |
| NFR03 | Kết nối MQTT mã hóa TLS, có xác thực; mật khẩu không nằm trong file chia sẻ công khai |
| NFR04 | Mất mạng không ảnh hưởng chức năng tại chỗ (nắp, cảnh báo) |
| NFR05 | Không dùng `delay()` dài; vòng lặp dựa trên `millis()` |
| NFR06 | Thêm thùng mới chỉ cần đổi `BIN_ID`, Dashboard tự nhận |
| NFR07 | Chi phí 0 đồng cho phần mềm (gói miễn phí HiveMQ Cloud, Node-RED mã nguồn mở) |

## 9. Giả định kỹ thuật (Assumptions) – cần nhóm xác nhận

| # | Giả định | Giá trị mặc định (sửa trong `config.h`) |
|---|---|---|
| A1 | Khoảng cách cảm biến mức rác → đáy khi thùng rỗng | `LEVEL_EMPTY_CM = 40` |
| A2 | Khoảng cách khi thùng được coi là đầy 100% (chừa khoảng mù HC-SR04 và khe nắp) | `LEVEL_FULL_CM = 5` |
| A3 | Công thức: `fill = (EMPTY − d) / (EMPTY − FULL) × 100`, giới hạn 0–100 → 90% ứng với d = 8,5 cm | — |
| A4 | Ngưỡng tay | 20 cm |
| A5 | Góc servo đóng/mở | 0° / 90° |
| A6 | Mỗi thùng có Wi-Fi 2.4 GHz | — |

**Cần đo lại A1, A2 theo thùng thật** của nhóm trước khi demo phần cứng.

## 10. Ràng buộc (Constraints)

- Thường chỉ có 1 bộ phần cứng → nhiều thùng được minh họa bằng: (a) Wokwi chạy song song nhiều tab với `BIN_ID` khác nhau, và/hoặc (b) thùng ảo trong Node-RED. Báo cáo phải ghi rõ đâu là thiết bị thật, đâu là giả lập.
- HiveMQ Cloud Serverless (miễn phí) có giới hạn số kết nối và lưu lượng; đủ cho đồ án.
- Wokwi miễn phí: dự án lưu lại có thể xem công khai → không lưu mật khẩu thật lâu dài trong dự án Wokwi.
- Wokwi không mô phỏng được: góc phản xạ thực của sóng siêu âm, nhiễu cơ khí, sụt áp nguồn servo.

## 11. Yêu cầu phần cứng / phần mềm

**Phần cứng (1 thùng):** ESP32 DevKit V1 (hoặc DevKitC), 2 × HC-SR04, 1 × servo SG90 (hoặc MG90S), 1 × LED đỏ + điện trở 220 Ω, 1 × buzzer active 5 V/3,3 V, 4 điện trở cho 2 cầu chia áp (1 kΩ + 2 kΩ), nguồn 5 V ≥ 1 A, dây cắm, breadboard.

**Phần mềm:** VS Code + PlatformIO (hoặc Arduino IDE 2.x), thư viện ESP32Servo, PubSubClient; Wokwi; HiveMQ Cloud; MQTTX; Node.js LTS + Node-RED + `node-red-dashboard`.

## 12. Trạng thái hiện tại (tại thời điểm lập tài liệu)

| Hạng mục | Trạng thái |
|---|---|
| HiveMQ Cloud cluster + credential | Nhóm đã làm (theo nhóm cung cấp) |
| MQTTX kết nối HiveMQ Cloud | Nhóm đã xác minh (theo nhóm cung cấp) |
| ESP32 → HiveMQ Cloud | **Chưa xác minh** |
| Firmware v3 (2 HC-SR04, % đầy) | Đã viết code; logic tính toán đã test đơn vị bằng g++; **chưa chạy trên Wokwi/phần cứng** |
| Dashboard Node-RED | Đã viết flow; hàm xử lý đã test đơn vị bằng Node.js; **chưa import/chạy trên Node-RED** |
| Kiểm thử hệ thống | **Chưa thực hiện** |

## 13. Kế hoạch triển khai theo thứ tự ưu tiên

| Ưu tiên | Việc | Ai làm | Đầu ra |
|---|---|---|---|
| 1 | Firmware v3 + Wokwi | AI viết, nhóm chạy thử | `03_Firmware_ESP32` |
| 2 | Xác minh ESP32 → HiveMQ → MQTTX | Nhóm | Ảnh chụp MQTTX, điền test case |
| 3 | Dashboard Node-RED | AI viết, nhóm import | `04_Dashboard_NodeRED` |
| 4 | Test end-to-end, đo độ trễ | Nhóm | Điền file test |
| 5 | Sơ đồ, báo cáo, slide, văn nói, kịch bản demo | AI soạn, nhóm điền thông tin + ảnh thật | `06`–`08` |
| 6 | Rà soát lần cuối với kết quả thật | AI + nhóm | Bản nộp |
