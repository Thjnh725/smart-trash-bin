# PHÂN TÍCH HIỆN TRẠNG & THIẾT KẾ v2 (bổ sung mô phỏng 3D)

Ngày 31/10/2026. Tài liệu v1 (`Phan_Tich_Hien_Trang.md`) giữ nguyên để tham khảo.

## 1. Đầu vào đã đọc

| Nguồn | Nội dung chính rút ra |
|---|---|
| Kế hoạch 10 tuần | Kiến trúc Sensing → Network → Middleware → Application, MQTT, Wokwi, ngưỡng 90 %, demo E2E |
| `smartbin_node (2).ino` (bản gốc) | HC-SR04 phát hiện tay, IR báo đầy (nhị phân), broker công cộng 1883 không TLS, topic `huit-iot-nhom-X/smartbin/01/...`, JSON `{"id","full","lid","dist"}` |
| Firmware v3 (đã có trong dự án) | 2 × HC-SR04 (tay + mức rác), % đầy, trễ 90/80, TLS HiveMQ, Last Will, topic `smartbin/<id>/...` |
| Flow Node-RED + Dashboard đang chạy | mqtt in telemetry/availability, tính trạng thái, ui_template, toast, ping, tab thùng ảo |
| Sơ đồ Use Case | Người dùng (mở/đóng nắp ⊃ phát hiện người), Lao công (cảnh báo, giám sát, cần thu gom, mất kết nối), MQTT Broker |
| Ảnh Node-RED/Dashboard | Chỉ nhận được sơ đồ Use Case; tình trạng Node-RED được kiểm tra trực tiếp trên laptop (Node-RED 5.0.9) |

## 2. Lỗi hiện tại và nguyên nhân

| Triệu chứng | Nguyên nhân (đã xác minh trên laptop) | Xử lý |
|---|---|---|
| Node MQTT `connecting` | Node broker = `your-cluster-id.s1.eu.hivemq.cloud` (giá trị mẫu), chưa có tài khoản | Nhập Cluster URL + tài khoản; thêm flow broker cục bộ |
| Dashboard 0 thùng | Không có kết nối broker → không nhận gì; firmware gốc dùng topic/JSON khác | Thống nhất topic + JSON cho mọi nguồn |
| "Chưa có thùng thật nào để ping" | Danh sách thùng rỗng; ping bỏ qua thùng ảo | Ping mọi thùng có client nhận lệnh, có `req_id` + `response` |
| Thùng ảo BIN002/003 trùng mã với thùng thật dự kiến | Flow tự sinh dữ liệu, không có thiết bị | Thay bằng 3 thùng 3D là MQTT client thật, tắt tab thùng ảo |

## 3. Kiến trúc mục tiêu

ESP32 / Wokwi / 3 thùng 3D (MQTT client ngang hàng) → HiveMQ Cloud (hoặc broker cục bộ) → Node-RED → Dashboard; chiều ngược Dashboard → `cmd` → đúng một thùng → `response`.

## 4. Chọn công nghệ 3D: Three.js

Chạy trong trình duyệt (không cài đặt, máy yếu vẫn chạy), WebSocket có sẵn để nói MQTT với HiveMQ (8884), Node-RED phục vụ được trang tại `/sim3d`, mã nguồn nhỏ dễ giải thích. Unity nặng và cần thư viện MQTT riêng; Babylon.js tương đương nhưng không có lợi thế thêm.

Client MQTT trong trình duyệt được tự viết (MQTT 3.1.1 tối giản) vì: không phụ thuộc CDN thứ hai, nhóm giải thích được từng gói tin khi bảo vệ, và kiểm thử tự động được trong môi trường không có thư viện.

## 5. Quyết định thiết kế quan trọng

1. **Mã thùng duy nhất:** BIN001–003 (3D), BIN_REAL_001 (ESP32), BIN_WOKWI_001 (Wokwi).
2. **Trường `source`** trong telemetry để Dashboard ghi rõ nguồn dữ liệu (không lẫn mô phỏng với thật).
3. **Logic 3D = logic firmware** (cùng tham số trong `bin_sim.js` và `config.h`).
4. **Mỗi thùng 3D một client, một Last Will** → "Simulate Offline" kích hoạt Last Will thật trên broker.
5. **Lệnh JSON có `req_id`**, không retained; `response` riêng; thiết bị chỉ subscribe `cmd` của mình → không vòng lặp.
6. **`close_lid` bị từ chối khi còn người** (an toàn).
7. **Broker cục bộ dự phòng** để demo không phụ thuộc Internet.
8. **Flow sinh từ mã nguồn** (`build_flows.js`) có kiểm tra tự động; giữ toàn bộ node cũ, chỉ thêm.

## 6. Kế hoạch đã thực hiện

| Giai đoạn | Việc | Kết quả |
|---|---|---|
| A | Phân tích | Tài liệu này |
| B | Thiết kế topic/payload/ID, chọn Three.js | README §2, báo cáo Chương 3 |
| C | Firmware v4, Node-RED v2, mô phỏng 3D, broker cục bộ | Các thư mục 03, 04, 09, 10 |
| D | Kiểm thử: 56 + 39 test đơn vị, 20 kịch bản E2E tự động, chạy thật trên laptop | 05, 11 |
| E | Báo cáo, slide, lời nói, kịch bản demo, README | 06, 07, 08 |
| F | Đóng gói ZIP | `Smart_Trash_Bin_Final_Project.zip` |

## 7. Việc nhóm cần làm tiếp

1. Tạo tài khoản HiveMQ, nhập vào Node-RED, chạy mô phỏng 3D qua WSS 8884 (TC23).
2. Biên dịch + nạp firmware lên ESP32 thật (TC01, TC02, TC19), chạy Wokwi (TC24), chụp MQTTX (TC03).
3. Cập nhật cột Actual Result trong `05_Kiem_Thu/testcases.py`, chạy lại để sinh bảng, rồi `node 06_Bao_Cao/src/build_bao_cao.js`.
4. Điền tên trường, khoa, GVHD, MSSV trên trang bìa báo cáo và slide.
