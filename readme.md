# Smart Trash Bin — cấu trúc code và demo Wokwi

**Bản v5** có firmware MQTT + 74HC595, server xác thực thiết bị và dashboard lịch sử. Xem [Hướng dẫn demo v5 trên VS Code](HUONG_DAN_DEMO.md).

## Trạng thái bản demo 74HC595 độc lập

Bản bổ sung ngày 28/11/2026. Đã đọc nội dung slide nhóm trong `07_Slide_Thuyet_Trinh/src/noi_dung.js` và tài liệu Wokwi 74HC595. Tệp giảng viên `esp32-74hc595-mqtt.html` đã thấy trên OneDrive nhưng bản xem trước chỉ hiện Loading; chưa đọc được nội dung. Hai liên kết GitHub cũng chưa truy xuất được. **Demo là bản nháp bổ sung, chưa xác nhận đúng slide thầy, chưa biên dịch hoặc chạy Wokwi.**

## Cấu trúc dự án

| Thư mục | Vai trò |
|---|---|
| `01_Phan_Tich` | Phân tích hiện trạng, thiết kế và firmware gốc |
| `02_So_Do` | Sơ đồ PNG/SVG, mã Mermaid, sơ đồ ghép chân |
| `03_Firmware_ESP32` | Firmware đầy đủ có MQTT/TLS; Arduino IDE/Wokwi và PlatformIO |
| `04_Dashboard_NodeRED` | Flow cloud/local, Function node, giao diện, build và test |
| `05_Kiem_Thu` | Test plan và test case |
| `06_Bao_Cao` | Báo cáo Word và mã tạo tài liệu |
| `07_Slide_Thuyet_Trinh` | Slide nhóm, lời thuyết trình, mã sinh |
| `08_Kich_Ban_Demo` | Kịch bản demo |
| `09_Mo_Phong_3D` | Three.js và MQTT WebSocket |
| `10_Cong_Cu` | Broker MQTT cục bộ |
| `11_Kiem_Thu_Tu_Dong` | E2E và minh chứng cũ |
| `12_Demo_Wokwi_74HC595` | Demo độc lập: ESP32, hai HC-SR04, servo, buzzer, 74HC595 và 8 LED |

## Đọc và hiểu code

Trong thư mục `12_Demo_Wokwi_74HC595`:

- `sketch.ino`: khai báo chân, đối tượng trạng thái, đọc cảm biến, xuất thanh LED, `setup()` và `loop()`.
- `smartbin_logic.h`: bản sao logic từ firmware gốc. Gồm tính phần trăm, lọc trung vị, xác nhận tay, điều khiển nắp, phát hiện lỗi và cảnh báo có trễ. Cần đồng bộ khi sửa logic gốc.
- `diagram.json`: linh kiện và kết nối Wokwi.
- `libraries.txt`: thư viện ESP32Servo cho Wokwi web.
- `platformio.ini`: môi trường build `demo`, ESP32 Arduino và ESP32Servo.
- `wokwi.toml`: đường dẫn firmware/ELF để Wokwi trong VS Code sử dụng.

`readDistance()` phát xung TRIG và chờ ECHO tối đa 25 ms. Khoảng cách = thời gian xung × 0.0343 / 2. Timeout trả -1.

`loop()` đọc tay mỗi 200 ms, xác nhận hai mẫu gần liên tiếp. Có tay trong 20 cm thì servo mở 90 độ; hết tay khoảng 3 giây thì đóng về 0 độ. Chỉ đo mức rác khi nắp đóng yên 1 giây; lấy mẫu mỗi giây, lọc trung vị tối thiểu 3 và tối đa 5 mẫu. Khoảng cách 40 cm tương ứng 0%, 5 cm tương ứng 100%. Cảnh báo bật từ 90%, chỉ tắt dưới 80%.

`showLevel()` tính số LED bằng `ceil(fill*8/100)`, tạo mặt nạ bit thấp, kéo LATCH thấp, gọi `shiftOut(DATA, CLOCK, MSBFIRST, bits)`, rồi kéo LATCH cao. 0% tắt hết, 50% sáng Q0–Q3, 100% sáng cả 8. Năm lần đo mức rác lỗi liên tiếp làm thanh LED nhấp nháy. Một mẫu tốt khôi phục sức khỏe cảm biến; cần đủ mẫu lọc để có mức đầy mới. Giá trị -1 nghĩa là chưa có số đo. Khi nắp mở, giữ số đo gần nhất.

**Demo bổ sung chạy ngoại tuyến, không có MQTT.** Firmware MQTT đầy đủ hiện có ở `03_Firmware_ESP32/PlatformIO/src/main.cpp`, cấu hình ở `include/config.h`, thông tin đăng nhập tạo từ `secrets.example.h`. Chưa ghép 74HC595 vào firmware MQTT khi chưa đối chiếu được slide thầy.

## Bảng ghép chân

| Tín hiệu | ESP32 GPIO | Chân linh kiện |
|---|---:|---|
| Phát hiện tay TRIG / ECHO | 5 / 18 | HC-SR04 hand |
| Đo rác TRIG / ECHO | 19 / 21 | HC-SR04 level |
| Servo | 13 | PWM |
| Buzzer | 14 | Chân dương, chân 2 trong Wokwi |
| LED cảnh báo | 27 | Anode, nối tiếp điện trở 1 kΩ |
| Dữ liệu | 23 | 74HC595 DS, chân IC 14 |
| Xung dịch | 22 | SHCP, chân 11 |
| Xung chốt | 25 | STCP, chân 12 |
| Cho phép đầu ra | GND | OE, chân 13, tích cực thấp |
| Reset | 3V3 | MR, chân 10, tích cực thấp |
| Nguồn thanh ghi | 3V3 / GND | VCC chân 16 / GND chân 8 |
| Thanh mức đầy | — | Q0…Q7 → mỗi điện trở 1 kΩ → anode LED; cathode về GND |

Q7S chưa dùng. HC-SR04 và servo dùng VIN trong mô phỏng; tất cả nối chung GND.

## Chạy Wokwi trên web

1. Tạo project ESP32 tại https://wokwi.com/projects/new/esp32 .
2. Thay nội dung `sketch.ino`, `diagram.json`; thêm `smartbin_logic.h` và `libraries.txt` từ thư mục demo.
3. Chọn ESP32Servo nếu Wokwi yêu cầu; bấm Start Simulation.
4. Mở Serial Monitor 115200; chọn HC-SR04 để điều chỉnh khoảng cách.

## Chạy trong Visual Studio Code

1. Cài VS Code, extension PlatformIO IDE và Wokwi Simulator từ marketplace chính thức. Wokwi có thể yêu cầu tài khoản/giấy phép theo gói sử dụng.
2. Open Folder **`12_Demo_Wokwi_74HC595`** để dùng cấu hình PlatformIO ngay tại gốc.
3. Chạy PlatformIO Build hoặc `pio run -e demo` trong terminal PlatformIO.
4. Khi có `.pio/build/demo/firmware.bin`, nhấn F1 → `Wokwi: Start Simulator`.
5. `wokwi.toml` trỏ tới firmware và ELF của environment `demo`.

Với firmware MQTT gốc: mở `03_Firmware_ESP32/PlatformIO`, tạo `include/secrets.h`, điền cấu hình rồi build `pio run -e bin_wokwi_001`. Đã bổ sung `diagram.json` cạnh `wokwi.toml`. Xem `README_Smart_Trash_Bin.md` để cấu hình HiveMQ và Node-RED.
Phương án B (sketch v5 trên wokwi.com + EMQX Cloud Serverless + chia sẻ Dashboard): xem `HUONG_DAN_DEMO.md`, mục 6. Thông báo Telegram (tuỳ chọn): mục 7. Node-RED Dashboard cho v5: mục 8. Dashboard quản lý nhiều thùng: mục 9.

## Kịch bản demo dự kiến

Các kết quả sau là mong đợi, chưa chạy xác nhận.

| Bước | Thao tác | Kết quả mong đợi |
|---|---|---|
| 1 | hand=100 cm, level=40 cm | Sau ít nhất 3 mẫu hợp lệ: 0%, nắp đóng, thanh LED tắt |
| 2 | hand=10 cm | Sau hai lần đọc: nắp mở 90 độ |
| 3 | Giữ hand=10 cm | Nắp tiếp tục mở |
| 4 | hand=100 cm | Khoảng 3 giây sau: nắp đóng |
| 5 | level=22.5 cm, nắp đóng | Bộ lọc ổn định: 50%, Q0–Q3 sáng |
| 6 | level=8 cm | Khoảng 91%, 8 LED sáng, đèn cảnh báo và còi nhấp nháy |
| 7 | level=10 cm | Khoảng 86%, cảnh báo vẫn bật |
| 8 | level=13 cm | Khoảng 77%, cảnh báo tắt |

Chờ khoảng 5–6 giây sau mỗi thay đổi mức rác để thay mẫu cũ. Kiểm tra mất echo để thử lỗi cảm biến; không giả định giao diện Wokwi cho phép nhập khoảng cách ngoài giới hạn.

## Đặc tính điện

- ESP32 dùng logic 3.3 V. Cấp 74HC595 bằng 3.3 V trong demo để cùng mức logic. Khi dùng IC chạy 5 V, cần đối chiếu datasheet đúng mã IC và chuyển mức nếu cần.
- HC-SR04 dùng 5 V. Mạch thật cần chia áp ECHO: ECHO → 1 kΩ → GPIO, GPIO → 2 kΩ → GND. Diagram nối ECHO trực tiếp chỉ để mô phỏng; không sao chép nguyên kết nối này sang mạch thật.
- Mỗi LED có điện trở 1 kΩ. Dòng ước tính `(3.3 - Vf)/1000`, khoảng 1.3 mA khi Vf=2 V; đối chiếu giới hạn dòng mỗi ngõ và tổng dòng của IC thực tế.
- Servo dùng nguồn 5 V riêng đủ dòng theo thông số servo, chung GND; không cấp servo từ chân 3V3. VIN trong mô phỏng được dùng như nguồn lý tưởng.
- Mạch thật thêm tụ 100 nF sát VCC/GND của 74HC595 và driver buzzer phù hợp tải. Chưa đo điện áp/dòng thực tế.

## Kiểm tra và công việc còn lại

Đã kiểm tra JSON: 24 linh kiện, 49 dây, các đầu dây tham chiếu đúng ID. Đây không phải kiểm chứng tên chân linh kiện hay chạy điện mô phỏng. Đã chạy lại bộ test Node-RED hiện có: 39 PASS, 0 FAIL; kết quả này không xác nhận demo mới.

Không tìm thấy `pio` hoặc `g++` trong PATH nên chưa build ESP32. Chưa chạy mô phỏng Wokwi, chưa có link demo hoặc ảnh PASS. Cần đọc tệp HTML thầy, đối chiếu phần MQTT, build và chạy các bước trên trước khi chốt. Chưa sửa slide hoặc đẩy GitHub; chưa có repository đích do người dùng chỉ định.

## Nguồn

- https://docs.wokwi.com/parts/wokwi-74hc595 — đã đọc tên chân và nguyên tắc dịch/chốt.
- https://github.com/wokwi/wokwi-elements/blob/5178c0cc1b455719fdf562169293797e29d73dac/src/esp32-devkit-v1-element.ts — người dùng cung cấp, chưa truy xuất được.
- https://github.com/haihoi2/74hc595 — người dùng cung cấp, chưa truy xuất được; demo dùng shiftOut chuẩn Arduino, chưa lấy code từ repo.
