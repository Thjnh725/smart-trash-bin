# Demo Smart Trash Bin v5 trên VS Code

Phương án đầy đủ theo hình của giảng viên dùng **ESP32 hoặc Wokwi → MQTT → Server IoT → MySQL → Dashboard web**. Node-RED và bộ mô phỏng cũ vẫn có thể dùng để chạy lại bài demo v4. Với firmware v5, hãy dùng dashboard mới để gửi lệnh có mã phiên.

## 1. Khởi động broker, database và dashboard

Yêu cầu Node.js 22.13 trở lên. Để demo đúng khối MySQL trong hình, mở Docker Desktop rồi chạy trong terminal VS Code tại thư mục gốc dự án:

```powershell
cd 13_Server_IoT
npm ci
docker compose up -d --wait
$env:MYSQL_URL = 'mysql://smartbin:smartbin-local-db@127.0.0.1:3307/smartbin'
npm run local
```

Giữ terminal này mở. `npm run local` khởi động cả broker và server, nên không chạy thêm `mini_broker.js` cùng cổng. Mở **http://127.0.0.1:3080**. Góc trên phải phải hiện **MQTT đã kết nối · MySQL**. Các mật khẩu trong Compose dành riêng cho demo trên `127.0.0.1`.

Nếu Docker chưa sẵn sàng, có thể bỏ lệnh Compose và bỏ biến `MYSQL_URL` (`Remove-Item Env:MYSQL_URL -ErrorAction SilentlyContinue`) rồi chạy `npm run local` để thử với SQLite. Chạy MySQL khi cần minh họa đúng database trong sơ đồ. Dữ liệu SQLite nằm trong `13_Server_IoT/data`, dữ liệu MySQL nằm trong Docker volume.

## 2. Chạy Wokwi ngay trong VS Code

1. Cài hoặc bật **PlatformIO IDE** và **Wokwi Simulator**. Hai extension này đã có trên máy dùng để rà soát dự án.
2. Trong **cửa sổ VS Code thứ hai**, dùng **File → Open Folder** mở đúng `03_Firmware_ESP32/PlatformIO`. Tại đó có `platformio.ini`, `diagram.json` và `wokwi.toml`.
3. Bấm **Ctrl+Shift+B → SmartBin: Build Wokwi**, hoặc từ terminal PlatformIO chạy `pio run -e bin_wokwi_001`. Bản build tạo `.pio/build/bin_wokwi_001/firmware.bin` và `firmware.elf`. Windows cũng có thể chạy `.\build-wokwi.ps1` trong thư mục này.
4. Bấm **F1 → Wokwi: Start Simulator**. Nếu extension yêu cầu license hoặc đăng nhập, hoàn tất theo giao diện Wokwi rồi chạy lại lệnh. Giữ tab mô phỏng hiển thị khi trình diễn.
5. Mở Serial Monitor của Wokwi. Kết quả mong đợi theo thứ tự là `[WiFi] connected`, `[MQTT] connected`, `[AUTH] PASS` và `telemetry … OK`. Dashboard xuất hiện `BIN_WOKWI_001` sau heartbeat đầu tiên.

Firmware demo dùng `Wokwi-GUEST` và kết nối tới `host.wokwi.internal:1883` qua Private IoT Gateway tích hợp trong Wokwi for VS Code. Bản local dựng được mà không cần `secrets.h`. Nếu báo lỗi Wi-Fi hoặc MQTT, kiểm tra simulator có dùng gateway cục bộ và broker vẫn đang chạy. [Cấu hình Wokwi](https://docs.wokwi.com/vscode/project-config#iot-gateway-esp32-wifi) · [Build PlatformIO cho Wokwi](https://docs.wokwi.com/vscode/platformio)

## 3. Kịch bản trình diễn

| Thao tác | Kết quả mong đợi |
|---|---|
| Ban đầu `hand=100 cm`, `level=40 cm` | Nắp đóng; sau khi có ít nhất ba mẫu, dashboard báo khoảng 0%, thanh 8 LED tắt |
| Kéo `hand=10 cm`, rồi trở về `100 cm` | Servo mở sau hai lần đọc gần liên tiếp; đóng khoảng 3 giây sau khi rời tay |
| Khi nắp đóng, đổi `level` từ `40` xuống `22,5 cm` | Đợi 5–6 giây để dữ liệu qua lọc trung vị; mức đầy khoảng 50%, 4 LED sáng |
| Đổi `level=8 cm` | Đợi 5–6 giây; khoảng 91%, 8 LED sáng, còi và LED cảnh báo nháy. Dashboard có sự kiện Báo đầy |
| Đưa `level=13 cm` sau khi báo đầy | Khoảng 77%; cảnh báo tắt sau khi bộ lọc cập nhật |
| Bấm **Mở nắp**, **Ping** hoặc **Đóng nắp** trên dashboard | ESP32 phản hồi; lịch sử điều khiển ghi kết quả. Khi `hand=10 cm`, lệnh đóng bị từ chối |
| Dừng simulator rồi giữ dashboard mở | Last Will hoặc timeout heartbeat báo Offline. Lịch sử số đo và lệnh vẫn truy vấn được |
| Chọn thùng và khoảng thời gian rồi bấm **Tra cứu** | Hiện biểu đồ, trung bình/đỉnh mức rác, số lần báo đầy, nhật ký sự kiện và nút tải CSV |

## 4. Demo quản lý ba thùng trong công viên

Giữ server chạy, mở terminal thứ hai ở `13_Server_IoT`, rồi chạy `npm run demo`. Ba thiết bị mô phỏng kết nối MQTT bằng ba mã riêng. Sau khoảng ba giây lấy mẫu, dashboard có các số đo sau.

| Số dùng trong lệnh demo | Điểm đặt | Mức đầy ban đầu |
|---|---|---:|
| `1` · `CV-01` | Cổng chính · bên phải lối vào, cạnh bảng nội quy | 25% |
| `2` · `CV-02` | Ven hồ · cạnh ghế đá ở bờ phía bắc | 95% |
| `3` · `CV-03` | Khu vui chơi · cạnh lối ra | 60% |

1. Mở http://127.0.0.1:3080. Mục **Cần thu gom** và sơ đồ sẽ chỉ đỏ điểm `CV-02`. Chọn dòng cảnh báo để xem đúng thùng và lịch sử.
2. Nhập `full 3` trong terminal demo. Khi cảm biến cập nhật, `CV-02` và `CV-03` cùng xuất hiện trong danh sách.
3. Nhập `empty 2` để giả lập đã thu gom thùng ven hồ. Khi mức đo của `CV-02` xuống dưới 80%, cảnh báo của thùng đó tắt. `CV-03` vẫn cần thu gom.
4. Dừng mô phỏng. Thùng từng báo đầy vẫn được đánh dấu là **mất kết nối, số đo cuối** cho đến khi có dữ liệu mới.

Vị trí demo nằm trong `13_Server_IoT/park.mjs`. Khi lắp ở công viên thật, cấu hình `PARK_NAME`, `PARK_STATIONS` và `DEVICE_PASSWORDS` trong `.env` của server để gán mỗi mã ESP32 vào một mã thùng, vị trí và mốc nhận diện. `x` và `y` là vị trí theo phần trăm trên sơ đồ minh họa.

Để chỉ chạy một thiết bị, đặt `$env:SIM_BIN_ID='BIN_SIM_001'` rồi chạy `npm run demo`. Các lệnh gồm `full`, `empty`, `hand`, `leave`, `fault` và `recover`. Để thử xác thực sai, đặt `$env:SIM_DEVICE_PASSWORD='sai'` và chạy lại. Server trả FAIL và không ghi telemetry của lần kết nối đó. Gỡ hai biến môi trường này để quay lại mặc định ba thùng.

Để dùng 3D tương tác, chạy `npm ci` và `npm run build` trong `3D`, rồi mở **http://127.0.0.1:3080/sim3d/**. Trong tab MQTT chọn **Thiết bị mô phỏng**, URL `ws://127.0.0.1:8083/mqtt`, ID `BIN_SIM_001` và mật khẩu **thiết bị** `smartbin-sim-demo`. Dừng mô phỏng terminal trước khi dùng cùng ID. Để quan sát Wokwi, chọn **Digital Twin**, nhập `BIN_WOKWI_001` và cùng URL broker. Digital Twin được phục vụ từ dashboard mới sẽ gửi nút mở/đóng qua API điều khiển của server.

## 5. Đối chiếu yêu cầu của giảng viên

| Khối | Cách thực hiện |
|---|---|
| Thiết bị và phần cứng | Hai HC-SR04, servo, còi, LED cảnh báo, 74HC595 và 8 LED. Firmware PlatformIO bật Wi-Fi modem power save trên cấu hình board thật. Xem [thiết kế lắp ráp](14_Phan_Cung/THIET_KE.md) |
| Authentication | `smartbin/<id>/auth/request` dùng `bin_id`, `req_id`, `password`. Server trả `auth/result` với PASS/FAIL (`ok`) và `key` khi hợp lệ. Mã phiên hết hạn nếu thiết bị không gia hạn |
| Collect | `telemetry` mang `key` và số thứ tự `seq`. Server kiểm tra mã phiên, cấu trúc dữ liệu và bản ghi lặp rồi lưu vào database |
| Control | `/api/commands` tạo yêu cầu, publish `cmd` có mã phiên và `req_id`, đối chiếu `response`. Nhật ký phân biệt thành công, từ chối và timeout |
| Keep alive | `keep_alive` gửi mỗi 10 giây, có `key` và uptime. Server báo offline sau 30 giây im lặng, hoặc sớm hơn nếu nhận Last Will |
| Web + MySQL | Dashboard trực tiếp, biểu đồ lịch sử, truy vấn và CSV, thống kê mức đầy và sự kiện, điều khiển và xem kết quả |

Tất cả tên topic trong bảng đều nằm dưới `smartbin/<id>/`. Gói có mật khẩu hoặc mã phiên không dùng retained. Mini broker dành cho demo loopback. Với broker từ xa, dùng `npm start`, `MQTT_URL=mqtts://…`, tài khoản broker, `DEVICE_PASSWORDS` và phân quyền topic để mỗi thiết bị chỉ gửi/nhận topic của mình. Firmware thật dùng `bin_real_001` với `include/secrets.h` tạo từ file mẫu. Ghép tài khoản và quyền của broker trước khi thử HiveMQ. Dashboard HTTP hiện phục vụ trên loopback.

Để kiểm thử dịch vụ, chạy `npm test` trong `13_Server_IoT`. Mặc định dùng SQLite tạm. Để kiểm thử MySQL, cấu hình `SMARTBIN_TEST_MYSQL` trỏ tới database thử nghiệm rồi chạy lại. Kiểm thử mô phỏng dùng `npm test` trong `3D`.
