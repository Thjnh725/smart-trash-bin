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

Tất cả tên topic trong bảng đều nằm dưới `smartbin/<id>/`. Gói có mật khẩu hoặc mã phiên không dùng retained. Mini broker dành cho demo loopback. Với broker từ xa, dùng `npm start`, `MQTT_URL=mqtts://…`, tài khoản broker, `DEVICE_PASSWORDS` và phân quyền topic để mỗi thiết bị chỉ gửi/nhận topic của mình. Firmware thật dùng `bin_real_001` với `include/secrets.h` tạo từ file mẫu. Ghép tài khoản và quyền của broker trước khi thử broker cloud (mục 6). Dashboard HTTP hiện phục vụ trên loopback.

Để kiểm thử dịch vụ, chạy `npm test` trong `13_Server_IoT`. Mặc định dùng SQLite tạm. Để kiểm thử MySQL, cấu hình `SMARTBIN_TEST_MYSQL` trỏ tới database thử nghiệm rồi chạy lại. Kiểm thử mô phỏng dùng `npm test` trong `3D`.

## 6. Phương án B: Wokwi.com + MQTT Cloud (EMQX Cloud Serverless)

Sơ đồ: **ESP32 trên Wokwi.com → EMQX Cloud Serverless (MQTT over TLS 8883) → Server IoT trên máy bạn → SQLite/MySQL → Dashboard**. Firmware, sơ đồ mạch, topic, payload, mã phiên và logic giữ nguyên v5; chỉ đổi broker. Bản local ở mục 1–2, bản v4 và Node-RED vẫn giữ nguyên để dự phòng.

> HiveMQ Cloud Serverless đã ngừng tạo cluster mới và dừng hoạt động ngày 31/12/2026 ([thông báo](https://docs.hivemq.com/hivemq-cloud/serverless-end-of-life.html)), nên phương án B chuyển sang EMQX. Cấu hình không phụ thuộc nhà cung cấp: đổi broker chỉ cần đổi URL, tài khoản và Root CA.

Quy tắc an toàn:
- Không dùng broker công cộng (`broker.emqx.io`, `broker.hivemq.com`...). Script kiểm thử và server sẽ từ chối các địa chỉ này.
- Không tắt kiểm tra chứng chỉ TLS. Firmware nạp gói Root CA trong `root_ca.h`; Node.js dùng kho CA hệ thống hoặc file `MQTT_CA_FILE`.
- Giữ **Spend Limit = 0** để không phát sinh chi phí.

Thông số EMQX Serverless cần biết ([cổng](https://docs.emqx.com/en/cloud/latest/deployments/port_guide_serverless.html), [gói](https://docs.emqx.com/en/cloud/latest/price/plans.html), [SNI](https://docs.emqx.com/en/cloud/latest/faq/deploy.html)):

| Mục | Giá trị |
|---|---|
| MQTT over TLS | cổng `8883` (ESP32, server Node.js) |
| WebSocket over TLS | cổng `8084`, đường dẫn `/mqtt` (Dashboard 3D trong trình duyệt) |
| Cổng 1883/8083 không mã hoá | **không hỗ trợ** |
| SNI | **bắt buộc**: thiếu SNI sẽ bị báo lỗi xác thực. ESP32 và Node.js tự gửi SNI khi kết nối bằng tên máy (không dùng địa chỉ IP) |
| CA | `emqxsl-ca.crt`, tải ở trang Overview |
| Miễn phí mỗi tháng | 1.000.000 phút phiên kết nối, 1 GB lưu lượng |
| Giới hạn | 1000 phiên, mỗi client tối đa 10 subscription và 10 tin/giây; deployment bị dừng nếu 30 ngày không có kết nối |

### 6.1. Tạo EMQX Cloud Serverless miễn phí

1. Vào https://www.emqx.com/en/cloud, chọn **Get Started Free**, đăng ký tài khoản và xác nhận email. Không cần thêm thẻ thanh toán.
2. Trong console, chọn **New Deployment** → **Serverless**. Chọn vùng gần Việt Nam (ví dụ Singapore), đặt tên `smartbin`.
3. Ở mục **Spend Limit**, giữ giá trị mặc định **0** (chỉ dùng hạn mức miễn phí, hết hạn mức thì deployment dừng chứ không tính tiền). Bấm **Deploy** và chờ trạng thái **Running**.
4. Kiểm tra lại sau khi tạo: **Deployment Settings → Billing Method** phải hiện Spend Limit là `0`. Không bấm **Change Spend Limit** và không thêm phương thức thanh toán.
5. Mở **Overview → Connection Information**, ghi lại **Address** (dạng `xxxxxxxx.ala.<vùng>.emqxsl.com`) và các cổng `8883`, `8084`. Bấm tải **CA Certificate** (`emqxsl-ca.crt`), lưu vào một thư mục ngoài dự án, ví dụ `C:\smartbin-secrets\emqxsl-ca.crt`.

### 6.2. Tạo hai tài khoản và phân quyền

**Access Control → Authentication → + Add**, tạo hai tài khoản, mỗi tài khoản một mật khẩu dài ngẫu nhiên (không dùng lại mật khẩu cá nhân):

| Tài khoản | Dùng ở đâu |
|---|---|
| `smartbin-server` | `.env` của `13_Server_IoT`, không chia sẻ |
| `smartbin-wokwi` | `secrets.h` trong sketch Wokwi công khai |

**Access Control → Authorization**: EMQX mặc định **cho phép** mọi topic chưa bị chặn, nên cần thêm luật để **mặc định từ chối**. Luật theo Username được xét trước, luật All Users xét sau; luật khớp đầu tiên được áp dụng.

| Tab | Đối tượng | Topic | Action | Permission |
|---|---|---|---|---|
| Username | `smartbin-server` | `smartbin/#` | Publish & Subscribe | Allow |
| Username | `smartbin-wokwi` | `smartbin/BIN_WOKWI_001/#` | Publish & Subscribe | Allow |
| All Users | (mọi tài khoản) | `#` | Publish & Subscribe | **Deny** |

Kết quả: `smartbin-wokwi` chỉ đọc/ghi được topic của thùng `BIN_WOKWI_001`, không đọc được mã phiên hay gửi lệnh tới thùng khác; mọi tài khoản khác bị chặn hết. Nếu sau này thêm ESP32 thật, tạo tài khoản riêng (ví dụ `smartbin-real-001`) với luật `smartbin/BIN_REAL_001/#`. ([Tài liệu phân quyền](https://docs.emqx.com/en/cloud/latest/deployments/default_authz.html))

### 6.3. Cấu hình server

```powershell
cd 13_Server_IoT
copy .env.example .env
notepad .env
```

Trong `.env`: xoá dòng `MQTT_URL=mqtt://127.0.0.1:1883`, bỏ dấu `#` ở khối **PHƯƠNG ÁN B** rồi điền:
- `MQTT_URL=mqtts://<Address>:8883` và `MQTT_WSS_URL=wss://<Address>:8084/mqtt`
- `MQTT_CA_FILE` trỏ tới file `emqxsl-ca.crt` đã tải (có thể bỏ trống vì Node.js đã có sẵn Root CA phổ biến)
- `MQTT_USERNAME`/`MQTT_PASSWORD` của `smartbin-server`
- `CHECK_DEVICE_USERNAME`/`CHECK_DEVICE_PASSWORD` của `smartbin-wokwi` (chỉ để kiểm thử phân quyền)
- `DEVICE_PASSWORDS`: tự đặt một mật khẩu ứng dụng cho `BIN_WOKWI_001`
- `PARK_STATIONS` và `DASHBOARD_PASSWORD`

Chạy `npm start` (không dùng `npm run local`). Dashboard: http://127.0.0.1:3080. File `.env` đã nằm trong `.gitignore`.

### 6.4. Tạo link Wokwi.com

1. Trong `03_Firmware_ESP32`, chạy `node tao_sketch_wokwi_web.mjs` để sinh thư mục `Wokwi_Web_v5` từ firmware v5 hiện tại (`--check` báo nếu thư mục cũ hơn mã PlatformIO).
2. Mở https://wokwi.com/projects/new/esp32, đăng nhập.
3. Thay nội dung `sketch.ino` và `diagram.json` bằng file cùng tên trong `Wokwi_Web_v5`.
4. Bấm mũi tên cạnh tab file → **New file…**, lần lượt tạo `config.h`, `smartbin_logic.h`, `root_ca.h`, `libraries.txt` và dán nội dung tương ứng.
5. Tạo file `secrets.h`, dán nội dung `secrets.example.h`, điền Address (chỉ tên máy, không kèm `mqtts://` và cổng), mật khẩu của **`smartbin-wokwi`** và mật khẩu ứng dụng `BIN_WOKWI_001` (trùng giá trị trong `DEVICE_PASSWORDS`). Tuyệt đối không dùng tài khoản `smartbin-server`.
6. Bấm **Save** rồi **Share** để lấy link `https://wokwi.com/projects/<số>`. Link này công khai: ai có link đều đọc được `secrets.h`, nên tài khoản trong đó chỉ có quyền ở 6.2.
7. Bấm **Start**. Serial Monitor cần hiện `[MQTT] connected` và `[AUTH] PASS`. Nếu báo `state=-2`: sai Address, mạng chặn cổng 8883 hoặc Root CA không khớp; `state=4` hoặc `5`: sai tài khoản, thiếu SNI hoặc bị luật phân quyền chặn; `[AUTH] FAIL`: mật khẩu ứng dụng không khớp `DEVICE_PASSWORDS`.

**Root CA:** `root_ca.h` chứa DigiCert Global Root G2, DigiCert Global Root CA và ISRG Root X1. Mở `emqxsl-ca.crt` bằng Windows (nháy đúp) và xem **Issued to**: nếu trùng một trong ba tên trên thì không cần sửa gì. Nếu khác, mở file bằng Notepad, chép khối `-----BEGIN CERTIFICATE-----…` vào cuối chuỗi trong `PlatformIO/include/root_ca.h` theo hướng dẫn đầu file, rồi chạy lại bước 1.

Muốn thử trước trong VS Code: điền `PlatformIO/include/secrets.h`, chạy `pio run -e bin_wokwi_cloud` và đổi `wokwi.toml` theo ghi chú trong file.

### 6.5. Kiểm thử thực tế

Khi server và sketch Wokwi đang chạy, mở cửa sổ PowerShell khác:

```powershell
cd 13_Server_IoT
npm run check:mqtt-cloud -- BIN_WOKWI_001 --reconnect
```

(Lệnh cũ `npm run check:hivemq` vẫn chạy cùng script.) Các bước kiểm tra:

| Bước | Nội dung |
|---|---|
| 0 | Dùng `mqtts://`, không phải broker công cộng, bật kiểm tra chứng chỉ, có SNI |
| 1a, 1b | Kết nối MQTT over TLS và WebSocket Secure; in phiên bản TLS và tên Root CA thật của broker |
| 2 | Server đã đăng ký topic trên broker |
| 3a, 3b | Thiết bị gửi telemetry; server xác thực và hiện online |
| 4a–4d | `ping`, `open_lid`, `close_lid` đi Dashboard → broker → thiết bị và có phản hồi |
| 5a–5e | Tài khoản `smartbin-wokwi` dùng được topic của mình và bị chặn topic thùng khác |
| 6a–6e | Bấm **Pause** trên Wokwi: Last Will `offline` và Dashboard báo offline; bấm **Resume**: thiết bị tự kết nối lại, xác thực lại và nhận lệnh |

Lưu ý khi chạy với Wokwi:
- Để cửa sổ Wokwi **luôn hiện trên màn hình** (tách thành cửa sổ riêng, đặt cạnh PowerShell). Trình duyệt làm chậm hoặc dừng tab bị che, mô phỏng sẽ đứng và broker cắt kết nối.
- Wokwi chạy chậm hơn thời gian thực (đo được khoảng 55%), nên bản Wokwi dùng keepalive 45 giây. Sau khi bấm **Pause**, EMQX mất khoảng 70–90 giây mới phát Last Will `offline`. ESP32 thật vẫn dùng keepalive 15 giây.
- Thời gian ở bước 6a, 6c được tính từ lúc script hiện lời nhắc, gồm cả lúc bạn thao tác trên Wokwi.

Script không in mật khẩu hay mã phiên. Chụp màn hình kết quả để đưa vào báo cáo. Có thể mở Dashboard 3D (`/sim3d`), tab **MQTT**, bấm **Mẫu MQTT Cloud - EMQX (:8084)**, thay `<deployment>`, chọn vai trò **Digital Twin** với mã `BIN_WOKWI_001` để theo dõi qua WSS (cần một tài khoản EMQX có quyền đọc topic đó).

### 6.6. Chia sẻ Dashboard cho giảng viên

Server chỉ mở trên máy bạn. Để giảng viên tự vào xem và gửi lệnh, dùng đường hầm HTTPS miễn phí của Cloudflare (không cần tài khoản, không mở cổng router):

1. Đặt `DASHBOARD_PASSWORD` trong `.env` và khởi động lại `npm start`. Không chia sẻ Dashboard khi chưa đặt mật khẩu.
2. Cài `cloudflared` (https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) rồi chạy:

```powershell
cloudflared tunnel --url http://127.0.0.1:3080
```

3. Gửi giảng viên: link `https://<ngẫu-nhiên>.trycloudflare.com` hiện trong cửa sổ, link Wokwi ở 6.4 và mật khẩu Dashboard (gửi riêng). Trình duyệt sẽ hỏi tên đăng nhập (gõ bất kỳ) và mật khẩu.
4. Giảng viên mở link Wokwi và link Dashboard ở **hai cửa sổ trình duyệt riêng, đặt cạnh nhau** (không để chung một cửa sổ khác tab, vì tab Wokwi bị che sẽ dừng mô phỏng). Bấm **Start**, chờ Serial Monitor hiện `[AUTH] PASS`, kéo thanh khoảng cách HC-SR04 và quan sát Dashboard cập nhật; bấm nút lệnh trên Dashboard và quan sát nắp/servo trên Wokwi.

Link `trycloudflare.com` chỉ sống khi máy bạn bật và cửa sổ `cloudflared` đang chạy; mỗi lần chạy lại sẽ ra link mới. Tắt cửa sổ đó sau buổi kiểm tra.

## 7. Thông báo Telegram (tuỳ chọn)

Server IoT (không phải ESP32) gửi tin Telegram khi trạng thái thùng **thay đổi**: thùng đầy (cảnh báo bật từ 90%), hết đầy (sau khi đổ rác, dưới 80%), mất kết nối (offline) và lỗi cảm biến đo mức rác. Tin có mã thùng, vị trí, mức đầy và giờ Việt Nam. Bot token chỉ nằm trong `.env` trên máy chạy server, không xuất hiện trong sketch Wokwi công khai. Topic MQTT, firmware và Dashboard không thay đổi. Dùng được cho cả bản local (mục 1) và bản cloud (mục 6).

Chống spam: mỗi thùng, mỗi loại sự kiện gửi tối đa một lần trong `TELEGRAM_COOLDOWN_S` giây (mặc định 60). Tin bị bỏ qua do chống spam hoặc gửi thành công đều hiện trên cửa sổ server. Lỗi mạng khi gửi Telegram chỉ ghi log, không làm chậm việc nhận dữ liệu MQTT.

### 7.1. Tạo bot

1. Trong Telegram, tìm **@BotFather** (có dấu tích xanh), gửi `/newbot`.
2. Đặt tên hiển thị (ví dụ `SmartBin Cảnh báo`) và username kết thúc bằng `bot` (ví dụ `smartbin_nhom_bot`).
3. BotFather trả về **token** dạng `123456789:AA...`. Chép thẳng vào `.env`, không gửi token cho người khác hay dán vào chat. Nếu lỡ lộ, gửi `/revoke` cho BotFather để đổi token.

### 7.2. Lấy chat_id

- **Gửi cho riêng bạn:** mở bot vừa tạo, bấm **Start** (hoặc gửi `/start`).
- **Gửi vào nhóm của cả đội/giảng viên:** thêm bot vào nhóm, rồi gửi trong nhóm `/start@<username_bot>`.

Sau đó mở trình duyệt **trên máy của bạn** tới `https://api.telegram.org/bot<TOKEN>/getUpdates` (thay `<TOKEN>`), tìm `"chat":{"id": ...}`. Số đó là `chat_id` (nhóm có số âm, ví dụ `-100...`). Nếu kết quả rỗng, gửi lại một tin cho bot rồi tải lại trang.

### 7.3. Cấu hình và thử

1. Trong `13_Server_IoT/.env`, bỏ dấu `#` và điền `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (khối THÔNG BÁO TELEGRAM trong `.env.example`).
2. Gửi tin thử:

```powershell
cd 13_Server_IoT
npm run check:telegram
```

3. Khởi động lại server (`npm start` hoặc `npm run local`). Dòng khởi động phải hiện `Telegram: bật`.
4. Thử thật: trên Wokwi kéo khoảng cách HC-SR04 đo mức rác xuống dưới khoảng 8 cm để thùng đầy (hoặc gõ `full 1` trong `npm run demo`), sau đó kéo lên lại để hết đầy; bấm **Pause** trên Wokwi khoảng 40 giây để nhận tin mất kết nối.

## 8. Node-RED Dashboard cho v5 (kiến trúc 4 tầng)

Đề tài yêu cầu tầng xử lý **MQTT Broker + Node-RED**. Bản v5 dùng cả hai, không thay thế nhau:

| Tầng | Thành phần |
|---|---|
| 1. Thiết bị | ESP32 trên Wokwi (hoặc ESP32 thật): HC-SR04, servo, buzzer, LED |
| 2. Truyền thông | Wi-Fi + MQTT qua EMQX Cloud (TLS 8883) hoặc broker cục bộ |
| 3. Xử lý | **Node-RED** (nhận dữ liệu, tính trạng thái, Dashboard `/ui`) + Server IoT (xác thực thiết bị, cấp mã phiên, lưu SQLite/MySQL) |
| 4. Ứng dụng | Node-RED Dashboard, Dashboard web của Server IoT, Telegram Bot |

**Cách Node-RED làm việc với v5:** Node-RED chỉ **subscribe** `smartbin/+/telemetry`, `availability`, `response` để hiển thị. Firmware v5 chỉ nhận lệnh có mã phiên, nên khi bấm nút, Node-RED gọi `POST /api/commands` của Server IoT. Server thêm mã phiên, publish `smartbin/<id>/cmd`, thiết bị trả lời ở `response`, và Node-RED hiện kết quả kèm thời gian phản hồi. Node-RED không lưu mã phiên và không publish lên broker. Flow v4 (`flows_smartbin.json`, `flows_smartbin_local.json`) giữ nguyên.

**Chạy (lần đầu cần cài Node-RED vào thư mục dự án):**

```powershell
cd 04_Dashboard_NodeRED
npm install
```

Mỗi lần demo, chạy Server IoT trước (`npm start` trong `13_Server_IoT`, hoặc `npm run local` khi không có Internet), rồi:

```powershell
cd 04_Dashboard_NodeRED
npm run start:v5
```

- Script tự đọc `13_Server_IoT/.env`: `MQTT_URL` là `mqtts://` thì dùng `flows_smartbin_v5.json` (EMQX, TLS, kiểm tra chứng chỉ), là `mqtt://127.0.0.1` thì dùng `flows_smartbin_v5_local.json`. Không cần nhập mật khẩu trong Node-RED.
- Dashboard Node-RED: http://127.0.0.1:1880/ui. Editor: http://127.0.0.1:1880.
- Chọn thùng ở ô **Thùng**, rồi bấm **Mở nắp / Đóng nắp / Ping**. Kết quả hiện ở bảng **Phản hồi lệnh gần nhất**.
- Nhóm **Mức đầy theo thời gian** vẽ mức đầy (%) của từng thùng trong 1 giờ gần nhất, kèm đường ngưỡng cảnh báo 90%. Khi demo, kéo thanh khoảng cách HC-SR04 đo mức rác trên Wokwi để thấy đường đi lên, vượt 90% thì bật cảnh báo.
- Node-RED chỉ mở trên máy bạn. **Không** chia sẻ cổng 1880 qua đường hầm, vì editor không có mật khẩu. Để giảng viên tự kiểm tra từ xa, chia sẻ Dashboard của Server IoT (mục 6.6). Khi trình diễn trực tiếp, mở Node-RED trên máy bạn.
- Sửa flow: sửa `functions/*.js` rồi chạy `npm run build`. Kiểm thử: `npm test`.

## 9. Dashboard quản lý nhiều thùng

Dashboard của Server IoT (http://127.0.0.1:3080) được thiết kế như một hệ thống quản lý cả công viên:

- **Tổng quan:** tổng số thùng (theo nguồn: Wokwi, ESP32 thật, mô phỏng), số thùng đang hoạt động, cần thu gom (≥ 90%), sắp đầy (70–89%), mất kết nối, lỗi cảm biến, mức đầy trung bình. Bấm vào một ô để lọc danh sách.
- **Bản đồ vị trí:** 8 vị trí trong công viên, mỗi thùng hiện mã và % đầy, màu theo trạng thái; thùng cần thu gom nhấp nháy.
- **Lộ trình thu gom:** các thùng cần thu gom xếp theo thứ tự ưu tiên (đầy nhất trước).
- **Cảnh báo gần đây:** báo đầy, đã thu gom, mất kết nối, lỗi cảm biến của mọi thùng (API `/api/events`).
- **Danh sách thùng:** tìm kiếm, lọc theo trạng thái, sắp xếp; mỗi dòng có Ping / Mở nắp / Đóng nắp; bấm vào dòng để xem chi tiết và lịch sử.

**Dữ liệu demo:** thùng `BIN_WOKWI_001` (CV-01, cổng chính) là firmware thật chạy trên Wokwi. Bảy thùng còn lại (`BIN_SIM_002`…`BIN_SIM_008`, CV-02…CV-08) là thiết bị giả lập, ghi rõ nguồn "Mô phỏng" trên Dashboard. Chúng cũng xác thực bằng mật khẩu ứng dụng riêng và gửi dữ liệu qua EMQX như thiết bị thật. Chạy song song với server:

```powershell
cd 13_Server_IoT
npm run demo
```

- Danh sách thùng giả lập lấy từ `SIM_BIN_IDS` trong `.env`, mật khẩu ứng dụng từ `DEVICE_PASSWORDS`, vị trí từ `PARK_STATIONS`.
- Chế độ tự chạy: mức rác mỗi thùng tăng dần với tốc độ khác nhau; thùng đầy khoảng 2 phút thì "đội vệ sinh" thu gom về 0%. Tắt bằng `SIM_AUTO=0`. Gõ lệnh trong cửa sổ để điều khiển tay, ví dụ `full 3`, `empty 3`, `fault 5`, `recover 5`.
- Thùng giả lập dùng tài khoản EMQX trong `MQTT_USERNAME` (`smartbin-server`). Muốn tách riêng, tạo tài khoản `smartbin-sim` với quyền trên `smartbin/BIN_SIM_.../#` rồi đặt `SIM_MQTT_USERNAME`, `SIM_MQTT_PASSWORD`.
- Telegram cũng báo cho các thùng giả lập. Nếu thấy nhiều tin, đặt `SIM_AUTO=0` hoặc tăng `TELEGRAM_COOLDOWN_S`.

**Mô hình 3D đồng bộ với thùng thật (Digital Twin qua Server IoT):** trên Dashboard bấm **Mô hình 3D** (góc trên, tự chọn thùng Wokwi/ESP32) hoặc nút **3D** ở từng dòng. Trang mở dạng `/sim3d/?bin=BIN_WOKWI_001`, lấy trạng thái thùng từ server mỗi giây (mức đầy, thanh 8 LED, cảnh báo, nắp, tay, lỗi cảm biến) và nút **Mở nắp / Đóng nắp** gửi lệnh thật qua server (có mã phiên). Không cần nhập tài khoản MQTT vào trình duyệt. Mở trang 3D không có `?bin=` thì chạy mô phỏng cục bộ như cũ.

**Điều khiển Wokwi từ trang 3D (giả lập cảm biến từ xa):** khi trang 3D theo dõi thùng Wokwi hoặc thùng giả lập, các nút **Đưa tay tới / Rời tay / Thêm rác / Làm đầy 95% / Thu gom / Lỗi cảm biến / Khôi phục** gửi lệnh `sim_hand`, `sim_fill`, `sim_fault`, `sim_clear` qua Server IoT (có mã phiên). Firmware Wokwi thay số đo HC-SR04 bằng giá trị được gửi, nhưng vẫn xử lý bằng **đúng logic thật**: xác nhận tay 2 mẫu, đóng nắp sau 3 giây, chỉ đo mức rác khi nắp đóng 1 giây, lọc trung vị, cảnh báo bật 90% / tắt 80%. Telemetry khi đó có thêm `"sim_override": true`. Giá trị giả lập tự hết hạn (tay 30 giây, mức rác 10 phút), bấm **Khôi phục** để quay lại thanh trượt trên Wokwi. Phần này chỉ biên dịch trong bản Wokwi (`RUN_ON_WOKWI=1`); ESP32 thật không nhận lệnh `sim_*`, và server cũng từ chối gửi lệnh này tới thiết bị có nguồn `esp32`. Khi thuyết trình, nên nói rõ đây là chức năng demo và vẫn có thể thao tác trực tiếp bằng thanh trượt trên Wokwi.
