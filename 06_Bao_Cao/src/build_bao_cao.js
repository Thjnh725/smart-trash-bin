// Sinh Bao_Cao_Do_An_Smart_Trash_Bin.docx   Chạy: node 06_Bao_Cao/src/build_bao_cao.js
const L = require('./docs_lib');
const { D, P, H1, H1n, H2, H3, B, N, BR, center, IMG, TABLE, CODE, footer, page, save, figs, tabs, styles, numbering } = L;
const tc = require('../../05_Kiem_Thu/testcases.json');
const e2e = require('../../11_Kiem_Thu_Tu_Dong/ket_qua/e2e_local_result.json');

(async () => {
  const body = [];
  const add = (...x) => x.flat().forEach(i => body.push(i));

  // ======================= CHƯƠNG 1 =======================
  add(H1('CHƯƠNG 1. TỔNG QUAN ĐỀ TÀI'));
  add(H2('1.1. Lý do chọn đề tài'));
  add(P('Thùng rác công cộng ở trường học, khu dân cư và văn phòng thường được thu gom theo lịch cố định. Cách làm này dẫn tới hai tình huống lãng phí: thùng đã tràn nhưng chưa tới lịch thu gom, hoặc lao công đi kiểm tra những thùng còn gần như rỗng. Người dùng phải chạm tay vào nắp bẩn, không an toàn về vệ sinh.', { indent: true }));
  add(P('Internet vạn vật (IoT) cho phép gắn cảm biến giá rẻ vào từng thùng, tự động mở nắp và gửi mức đầy về một nơi giám sát tập trung. Đề tài phù hợp với nội dung môn IoT vì đi đủ bốn tầng **Sensing → Network → Middleware → Application** và có thể triển khai trong phạm vi sinh viên.', { indent: true }));
  add(H2('1.2. Bối cảnh và vấn đề'));
  add(B('Không biết thùng nào đầy để ưu tiên thu gom; rác tràn gây mất vệ sinh.'));
  add(B('Người dùng phải chạm tay vào nắp thùng.'));
  add(B('Khi có nhiều thùng, không có màn hình tổng hợp; không biết thùng nào hỏng hoặc mất kết nối.'));
  add(B('Nhóm chỉ có một bộ ESP32 nên cần mô phỏng để chứng minh hệ thống nhiều thùng.'));
  add(H2('1.3. Mục tiêu'));
  ['Tự động mở nắp khi phát hiện người dùng và tự đóng sau 3 giây không còn người.',
   'Đo khoảng cách tới mặt rác, quy đổi ra phần trăm đầy; cảnh báo tại chỗ (LED + buzzer) khi ≥ 90 %.',
   'Truyền dữ liệu qua Wi-Fi và MQTT tới HiveMQ Cloud; phát hiện thùng mất kết nối bằng Last Will.',
   'Giám sát tập trung nhiều thùng trên Node-RED Dashboard, xác định thùng cần thu gom, gửi lệnh ngược lại cho thùng.',
   'Mô phỏng 3D ba thùng rác có luồng dữ liệu MQTT thật, để demo hệ thống nhiều thùng khi chỉ có một ESP32.'].forEach(t => add(N(t)));
  add(H2('1.4. Phạm vi'));
  add(P('**Trong phạm vi:** firmware ESP32 (một thùng/một ESP32), mô phỏng phần cứng trên Wokwi, mô phỏng 3D ba thùng trên trình duyệt, MQTT broker HiveMQ Cloud (và broker cục bộ dự phòng), Node-RED xử lý và hiển thị, kiểm thử.'));
  add(P('**Ngoài phạm vi:** tối ưu lộ trình thu gom, ứng dụng di động, cơ sở dữ liệu lịch sử dài hạn, pin/năng lượng mặt trời, vỏ thùng cơ khí hoàn chỉnh.'));
  add(H2('1.5. Đối tượng sử dụng'));
  add(B('**Người dùng** bỏ rác: chỉ cần đưa tay/đến gần, nắp tự mở.'));
  add(B('**Lao công / người quản lý**: xem Dashboard, biết thùng nào đầy, mất kết nối, lỗi cảm biến; gửi lệnh mở nắp khi kiểm tra.'));
  add(B('**Hệ thống ngoài**: MQTT Broker (HiveMQ Cloud) trung chuyển dữ liệu.'));
  add(H2('1.6. Phương pháp thực hiện'));
  add(P('Nhóm làm theo kế hoạch 10 tuần: phân tích yêu cầu → mô phỏng chức năng cốt lõi trên Wokwi → kết nối Wi-Fi/MQTT → hoàn thiện kiến trúc 4 tầng → xây dựng Dashboard → tích hợp end-to-end → kiểm thử → hoàn thiện. Mỗi chức năng đều có kiểm thử: kiểm thử đơn vị (logic firmware bằng g++, Function Node-RED bằng Node.js), kiểm thử tích hợp tự động (mô phỏng 3D + broker + Function Node-RED) và kiểm thử thủ công trên laptop của nhóm.', { indent: true }));
  add(H2('1.7. Ý nghĩa'));
  add(P('Về học tập, đề tài giúp nhóm hiểu toàn bộ chuỗi IoT từ cảm biến tới ứng dụng, đặc biệt là cơ chế publish/subscribe, QoS, retained message, Last Will. Về thực tiễn, mô hình có thể mở rộng thành hệ thống quản lý thu gom rác theo nhu cầu cho một khuôn viên.', { indent: true }));
  add(H2('1.8. Cấu trúc báo cáo'));
  add(P('Chương 1 giới thiệu đề tài; Chương 2 trình bày cơ sở lý thuyết; Chương 3 phân tích và thiết kế; Chương 4 mô tả triển khai; Chương 5 kiểm thử và đánh giá; Chương 6 kết luận. Phần phụ lục gồm trích đoạn mã nguồn, sơ đồ, kết quả kiểm thử và phân công.'));

  // ======================= CHƯƠNG 2 =======================
  add(H1('CHƯƠNG 2. CƠ SỞ LÝ THUYẾT'));
  add(H2('2.1. Internet of Things và kiến trúc 4 tầng'));
  add(P('IoT là mạng các thiết bị có cảm biến, bộ xử lý và khả năng kết nối, trao đổi dữ liệu qua Internet mà không cần con người can thiệp trực tiếp. Đồ án dùng mô hình 4 tầng: **Sensing** (cảm biến, cơ cấu chấp hành, vi điều khiển), **Network** (Wi-Fi, TCP/IP, TLS), **Middleware** (MQTT broker), **Application** (Node-RED, Dashboard).', { indent: true }));
  add(H2('2.2. ESP32'));
  add(P('ESP32 là SoC của Espressif, CPU Xtensa 2 nhân tới 240 MHz, tích hợp Wi-Fi 2.4 GHz và Bluetooth, nhiều GPIO hỗ trợ PWM (LEDC). Lập trình bằng Arduino framework. Mức logic 3,3 V nên chân ECHO 5 V của HC-SR04 cần cầu chia áp trên mạch thật.', { indent: true }));
  add(H2('2.3. Cảm biến siêu âm HC-SR04 và servo SG90'));
  add(P('HC-SR04 phát xung siêu âm 40 kHz khi chân TRIG nhận xung 10 µs, chân ECHO giữ mức cao trong thời gian sóng đi và về. Khoảng cách d = t × 0,0343 / 2 (cm). Tầm đo khoảng 2–400 cm. Đồ án dùng hai cảm biến: một chiếu ra trước để phát hiện tay (≤ 20 cm), một gắn dưới nắp chiếu xuống để đo mức rác.', { indent: true }));
  add(P('Servo SG90 điều khiển bằng xung PWM 50 Hz, độ rộng xung 0,5–2,4 ms tương ứng 0–180°. Nắp đóng ở 0°, mở ở 90°. LED đỏ và buzzer active dùng cho cảnh báo tại chỗ.', { indent: true }));
  add(H2('2.4. Giao thức MQTT'));
  add(P('MQTT là giao thức publish/subscribe nhẹ chạy trên TCP. Các client không gửi trực tiếp cho nhau mà qua **broker**. Dữ liệu được gửi lên **topic** dạng cây (ví dụ `smartbin/BIN001/telemetry`); bên nhận đăng ký topic, có thể dùng ký tự đại diện `+` (một cấp) và `#` (nhiều cấp).', { indent: true }));
  add(TABLE([
    ['Khái niệm', 'Ý nghĩa', 'Cách dùng trong đồ án'],
    ['QoS 0', 'Gửi tối đa 1 lần, không xác nhận', 'Telemetry định kỳ (mất 1 gói không sao, 10 s sau có gói mới)'],
    ['QoS 1', 'Gửi ít nhất 1 lần, có PUBACK', 'availability, lệnh cmd, response'],
    ['Retained', 'Broker giữ gói cuối của topic, gửi ngay cho client mới đăng ký', 'telemetry, availability: mở Dashboard sau vẫn thấy dữ liệu'],
    ['Last Will (LWT)', 'Gói broker tự phát khi client mất kết nối bất thường', 'availability = "offline" → Dashboard báo mất kết nối'],
    ['Keepalive', 'Chu kỳ client phải có liên lạc với broker', 'ESP32 15 s; quá ~1,5 × keepalive broker coi là mất kết nối'],
    ['MQTT over WebSocket', 'MQTT bọc trong WebSocket để chạy trong trình duyệt', 'Mô phỏng 3D: HiveMQ Cloud cổng 8884 (wss), đường dẫn /mqtt']
  ], [2, 4, 5], 'Các khái niệm MQTT sử dụng trong đồ án'));
  add(H2('2.5. HiveMQ Cloud và MQTTX'));
  add(P('HiveMQ Cloud là dịch vụ MQTT broker trên đám mây, gói miễn phí đủ cho đồ án. Mỗi cluster có địa chỉ dạng `<id>.s1.eu.hivemq.cloud`, bắt buộc TLS: cổng **8883** cho MQTT/TCP và **8884** cho MQTT qua WebSocket (trình duyệt). Tài khoản thiết bị được tạo trong mục Access Management. MQTTX là ứng dụng MQTT client có giao diện, dùng để subscribe/publish thử khi kiểm tra.', { indent: true }));
  add(H2('2.6. Node-RED và Dashboard'));
  add(P('Node-RED là công cụ lập trình luồng (flow) trên nền Node.js: kéo thả các node (mqtt in, function, ui_template…) và nối dây. Gói node-red-dashboard tạo giao diện web tại `/ui`. Trong đồ án Node-RED là thành phần trung tâm: nhận dữ liệu, tính trạng thái, phát hiện mất kết nối, sinh cảnh báo, gửi lệnh, đồng thời phục vụ trang mô phỏng 3D tại `/sim3d`.', { indent: true }));
  add(H2('2.7. Wokwi và mô phỏng 3D'));
  add(P('**Wokwi** mô phỏng phần cứng và chạy đúng firmware ESP32 (HC-SR04 có thanh kéo khoảng cách, servo, LED, buzzer), có Wi-Fi ảo "Wokwi-GUEST" ra Internet. Wokwi trả lời câu hỏi "firmware có chạy đúng với linh kiện không".', { indent: true }));
  add(P('**Mô phỏng 3D** là thành phần khác hẳn: thể hiện trực quan môi trường thùng rác (nắp, mức rác, người dùng, vùng cảm biến, LED) và hoạt động như ba thiết bị IoT thật trên mạng MQTT. Nhóm dùng **Three.js** (thư viện WebGL cho trình duyệt) vì chạy được trên mọi máy Windows có trình duyệt, không cần cài đặt, nhẹ, kết nối MQTT qua WebSocket dễ dàng và tích hợp được vào Node-RED. Unity/Babylon.js được cân nhắc nhưng Unity nặng, cần build và thư viện MQTT riêng; Babylon.js tương đương Three.js nhưng nhóm chọn Three.js vì tài liệu tiếng Việt và ví dụ phong phú hơn.', { indent: true }));
  add(TABLE([
    ['Tiêu chí', 'Three.js (chọn)', 'Unity', 'Babylon.js'],
    ['Cài đặt trên Windows', 'Không cần (trình duyệt)', 'Unity Hub + Editor vài GB', 'Không cần'],
    ['Phần cứng', 'Nhẹ, chạy máy văn phòng', 'Cần GPU khá', 'Nhẹ'],
    ['MQTT', 'WebSocket có sẵn trong trình duyệt', 'Cần thư viện C# (M2Mqtt…)', 'WebSocket'],
    ['Tích hợp Node-RED', 'Phục vụ trực tiếp tại /sim3d', 'Không', 'Có thể'],
    ['Mã nguồn để nộp', '1 file HTML + 5 file JS', 'Project lớn', 'Tương tự Three.js']
  ], [3, 3, 3, 3], 'So sánh công nghệ mô phỏng 3D'));

  // ======================= CHƯƠNG 3 =======================
  add(H1('CHƯƠNG 3. PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG'));
  add(H2('3.1. Hiện trạng trước khi hoàn thiện'));
  add(P('Khi bắt đầu giai đoạn này nhóm đã có: firmware `smartbin_node (2).ino`, flow Node-RED và Dashboard, sơ đồ Use Case. Phân tích cho thấy:', { indent: true }));
  add(TABLE([
    ['Vấn đề', 'Nguyên nhân', 'Cách xử lý'],
    ['Node MQTT trong Node-RED luôn "connecting"', 'Node broker còn địa chỉ mẫu your-cluster-id.s1.eu.hivemq.cloud, chưa nhập tài khoản', 'Hướng dẫn nhập Cluster URL + tài khoản; thêm bản flow dùng broker cục bộ để demo không cần Internet'],
    ['Dashboard 0 thùng', 'Không kết nối được broker; firmware cũ gửi lên topic khác (huit-iot-nhom-X/smartbin/01/…) với JSON khác ({"id","full","lid","dist"})', 'Thống nhất topic smartbin/<bin_id>/… và một schema JSON cho mọi nguồn'],
    ['"Chưa có thùng thật nào để ping"', 'Chưa nhận telemetry nào nên danh sách thùng rỗng; hàm ping bỏ qua thùng ảo', 'Ping gửi tới mọi thùng có client nhận lệnh (ESP32, Wokwi, 3D), có req_id và response'],
    ['Firmware cũ đo đầy bằng IR (chỉ có đầy/không đầy)', 'Không có % đầy', 'HC-SR04 thứ hai đo khoảng cách → % đầy (đã có từ firmware v3, giữ nguyên)'],
    ['Firmware cũ dùng broker công cộng không TLS, không mật khẩu', 'Ai cũng đọc/ghi được topic', 'HiveMQ Cloud, TLS 8883, tài khoản nằm trong secrets.h (không đưa lên Git)'],
    ['Thùng ảo BIN002/BIN003 do flow tự sinh', 'Không có thiết bị thật phía sau, không nhận lệnh', 'Thay bằng 3 thùng 3D là MQTT client thật; tắt tab thùng ảo cũ']
  ], [3, 4, 4], 'Hiện trạng và nguyên nhân lỗi'));
  add(H2('3.2. Yêu cầu chức năng'));
  add(TABLE([
    ['Mã', 'Yêu cầu', 'Thành phần'],
    ['FR01', 'Phát hiện người dùng trong vùng ≤ 20 cm (2 lần đo liên tiếp)', 'ESP32 / 3D'],
    ['FR02', 'Mở nắp khi có người; đóng sau 3 s không có người', 'ESP32 / 3D'],
    ['FR03', 'Đo mức rác khi nắp đóng yên ≥ 1 s, lọc trung vị 5 mẫu, tính % đầy', 'ESP32 / 3D'],
    ['FR04', 'Cảnh báo LED + buzzer khi ≥ 90 %, tắt khi < 80 % (trễ)', 'ESP32 / 3D'],
    ['FR05', 'Gửi telemetry JSON định kỳ 10 s và khi thay đổi', 'ESP32 / 3D'],
    ['FR06', 'Báo online khi kết nối, Last Will "offline" khi mất kết nối', 'ESP32 / 3D'],
    ['FR07', 'Nhận lệnh ping / open_lid / close_lid, trả response', 'ESP32 / 3D'],
    ['FR08', 'Dashboard tổng hợp: tổng, bình thường, đầy, mất kết nối, cần thu gom, lỗi cảm biến', 'Node-RED'],
    ['FR09', 'Danh sách thùng: mã, nguồn, % đầy, nắp, cảnh báo, trạng thái, Wi-Fi, cập nhật gần nhất', 'Node-RED'],
    ['FR10', 'Phát hiện mất kết nối bằng LWT hoặc quá 30 s không có dữ liệu', 'Node-RED'],
    ['FR11', 'Chọn thùng và gửi lệnh; hiển thị phản hồi và độ trễ', 'Node-RED'],
    ['FR12', 'Mô phỏng 3D: chọn thùng, Approach, Add Trash, Open/Close Lid, Simulate Full/Offline, Reset, lỗi cảm biến', 'Mô phỏng 3D'],
    ['FR13', 'Hiển thị bản sao số (digital twin) của ESP32 thật/Wokwi trong cảnh 3D', 'Mô phỏng 3D']
  ], [1.2, 7, 2.2], 'Yêu cầu chức năng'));
  add(H2('3.3. Yêu cầu phi chức năng'));
  add(B('**Bảo mật:** không hardcode mật khẩu trong mã nguồn nộp; TLS khi dùng HiveMQ Cloud; mật khẩu Node-RED lưu trong flows_cred.json (mã hóa); mô phỏng 3D chỉ lưu mật khẩu khi người dùng tích "Ghi nhớ".'));
  add(B('**Không chặn:** firmware không dùng delay dài; mất mạng vẫn mở nắp, cảnh báo tại chỗ.'));
  add(B('**Độ trễ:** Dashboard cập nhật trong vòng ~1–2 s sau khi thùng đổi trạng thái (đo được 1,55 s gồm 1,4 s người 3D đi tới).'));
  add(B('**Khả năng mở rộng:** thêm thùng chỉ cần đổi BIN_ID; Dashboard tự nhận thùng mới.'));
  add(B('**Dễ demo:** có broker cục bộ dự phòng khi không có Internet.'));
  add(H2('3.4. Use Case'));
  add(await IMG('02_So_Do/H08_usecase_smartbin_nhieu_thung.png', 'Sơ đồ Use Case hệ thống thùng rác thông minh nhiều thùng', 560));
  add(P('Mọi use case trong sơ đồ đều có chức năng tương ứng: "Mở/Đóng nắp tự động" include "Phát hiện người dùng" (FR01–FR02); "Cảnh báo tại chỗ" include "Phát hiện trạng thái đầy" (FR03–FR04); "Giám sát tất cả thùng" include "Gửi trạng thái qua MQTT" (FR05, FR08–FR09); hai use case mở rộng "Xác định thùng cần thu gom" và "Phát hiện thùng mất kết nối" tương ứng FR08 và FR06, FR10.', { indent: true }));
  add(H2('3.5. Kiến trúc tổng thể'));
  add(await IMG('02_So_Do/H01_kien_truc_iot.png', 'Kiến trúc IoT 4 tầng của hệ thống v2', 600));
  add(P('ESP32 thật, ESP32 trên Wokwi và ba thùng 3D đều là **MQTT client ngang hàng**: cùng topic, cùng JSON. Vì vậy Node-RED xử lý mọi nguồn bằng một flow duy nhất, chỉ phân biệt qua trường `source`. Broker chính là HiveMQ Cloud; `mini_broker.js` là broker cục bộ dự phòng cho demo không có Internet.', { indent: true }));
  add(H2('3.6. Quy ước mã thùng'));
  add(TABLE([
    ['Mã thùng', 'Nguồn (source)', 'Thiết bị'],
    ['BIN001, BIN002, BIN003', 'sim3d', '3 thùng trong mô phỏng 3D'],
    ['BIN_REAL_001', 'esp32', 'ESP32 thật (firmware, RUN_ON_WOKWI = 0)'],
    ['BIN_WOKWI_001', 'wokwi', 'ESP32 trên Wokwi (RUN_ON_WOKWI = 1)'],
    ['BIN_FLOW_01', 'sim', 'Thùng ảo kiểu cũ trong Node-RED (đã tắt, chỉ dự phòng)']
  ], [3, 2, 5], 'Quy ước mã thùng (mỗi mã là duy nhất)'));
  add(H2('3.7. Thiết kế MQTT'));
  add(TABLE([
    ['Topic', 'Chiều', 'Payload', 'QoS', 'Retained'],
    ['smartbin/<id>/telemetry', 'thùng → broker', 'JSON (bảng 6)', '0', 'Có'],
    ['smartbin/<id>/availability', 'thùng → broker', '"online" | "offline" (Last Will)', '1', 'Có'],
    ['smartbin/<id>/cmd', 'Node-RED → thùng', '"ping" hoặc {"cmd":"ping|open_lid|close_lid","req_id":"…"}', '1', 'Không'],
    ['smartbin/<id>/response', 'thùng → Node-RED', '{"bin_id","req_id","cmd","ok","detail"}', '1', 'Không']
  ], [3.2, 2.2, 4.4, 0.8, 1.2], 'Danh sách topic'));
  add(TABLE([
    ['Trường', 'Kiểu', 'Ý nghĩa'],
    ['bin_id', 'chuỗi', 'Mã thùng'],
    ['fill_level', 'số | null', '% đầy 0–100; null khi chưa đo được'],
    ['distance_cm', 'số | null', 'Khoảng cách cảm biến → mặt rác (cm)'],
    ['lid_status', '"open" | "closed"', 'Trạng thái nắp'],
    ['hand_detected', 'bool', 'Đang có người trong vùng cảm biến'],
    ['warning', 'bool', 'Cảnh báo đầy (bật ≥ 90 %, tắt < 80 %)'],
    ['sensor_ok', 'bool', 'false khi 5 lần đo mức rác liên tiếp lỗi'],
    ['rssi', 'số | null', 'Cường độ Wi-Fi (dBm); null với thùng 3D'],
    ['uptime_s, ts, seq', 'số', 'Thời gian chạy, epoch giây (0 nếu chưa có NTP), số thứ tự gói'],
    ['fw', 'chuỗi', '"4.0.0" (ESP32) | "sim3d-1.0"'],
    ['source', 'chuỗi', '"esp32" | "wokwi" | "sim3d"'],
    ['simulated', 'bool', 'true nếu không phải phần cứng thật']
  ], [2.5, 2.5, 5], 'Schema telemetry JSON thống nhất'));
  add(CODE('{"bin_id":"BIN002","fill_level":95,"distance_cm":6.8,"lid_status":"closed",\n "hand_detected":false,"warning":true,"sensor_ok":true,"rssi":null,"uptime_s":14,\n "ts":1793423343,"seq":3,"fw":"sim3d-1.0","source":"sim3d","simulated":true}'));
  add(P(''));
  add(await IMG('02_So_Do/H04_luong_mqtt.png', 'Luồng topic MQTT giữa thiết bị, broker và ứng dụng', 600));
  add(P('**Chống vòng lặp lệnh:** thiết bị chỉ subscribe `smartbin/<id của nó>/cmd`, không subscribe telemetry; Node-RED chỉ publish lên `cmd`, không publish telemetry; lệnh không retained nên thiết bị khởi động lại không nhận lại lệnh cũ; phản hồi đi trên topic riêng `response`.', { indent: true }));
  add(H2('3.8. Thiết kế phần cứng'));
  add(await IMG('02_So_Do/H02_khoi_phan_cung.png', 'Sơ đồ khối phần cứng một thùng', 600));
  add(await IMG('02_So_Do/H03_so_do_dau_noi.png', 'Sơ đồ đấu nối GPIO (firmware v4)', 600));
  add(TABLE([
    ['Linh kiện', 'SL/thùng', 'Chân ESP32', 'Ghi chú'],
    ['ESP32 DevKit', '1', '—', 'Wi-Fi 2.4 GHz'],
    ['HC-SR04 #1 (phát hiện tay)', '1', 'TRIG 5, ECHO 18', 'ECHO qua cầu chia áp 1k/2k'],
    ['HC-SR04 #2 (mức rác)', '1', 'TRIG 19, ECHO 21', 'Gắn dưới nắp, chiếu xuống'],
    ['Servo SG90', '1', 'PWM 13', 'Nguồn 5 V riêng, chung GND'],
    ['Buzzer active', '1', 'GPIO 14', ''],
    ['LED đỏ + điện trở 220 Ω', '1', 'GPIO 27', ''],
    ['Nguồn 5 V ≥ 1 A', '1', '5V/VIN, GND', '']
  ], [3.5, 1.2, 2.5, 3], 'Bảng linh kiện (BOM) và GPIO'));
  add(H2('3.9. Activity, Sequence và trạng thái nắp'));
  add(await IMG('02_So_Do/H05_activity.png', 'Activity diagram vòng lặp firmware', 470, 700));
  add(await IMG('02_So_Do/H10_trang_thai_nap.png', 'Máy trạng thái nắp (có lệnh từ xa)', 520));
  add(await IMG('02_So_Do/H06_sequence_mo_nap_canh_bao.png', 'Sequence: mở nắp, đo mức rác và cảnh báo đầy', 600));
  add(await IMG('02_So_Do/H07_sequence_mat_ket_noi.png', 'Sequence: phát hiện mất kết nối bằng Last Will', 560));
  add(await IMG('02_So_Do/H11_sequence_lenh_dashboard.png', 'Sequence: Dashboard gửi lệnh tới thùng và nhận phản hồi', 600));
  add(H2('3.10. Thiết kế Node-RED và Dashboard'));
  add(TABLE([
    ['Node', 'Vai trò'],
    ['mqtt in: telemetry / availability / phản hồi lệnh', 'Subscribe smartbin/+/telemetry, smartbin/+/availability, smartbin/+/response'],
    ['Lưu telemetry, Lưu availability', 'Cập nhật trạng thái từng thùng trong flow context "bins"; tin retained cũ không được coi là bằng chứng thiết bị đang sống'],
    ['inject 5 s', 'Định kỳ tính lại để phát hiện thùng im lặng > 30 s'],
    ['Tính trạng thái + tổng hợp', 'Xếp loại Đầy / Mất kết nối / Lỗi cảm biến / Bình thường, KPI, danh sách cần thu gom, toast khi đổi trạng thái, danh sách cho ô chọn thùng'],
    ['Bảng giám sát (ui_template)', 'KPI, cần thu gom, bảng thùng, bảng phản hồi lệnh'],
    ['Chọn thùng + Mở/Đóng/Ping', 'Tạo lệnh JSON có req_id, gửi smartbin/<id>/cmd (QoS 1, không retained)'],
    ['Lưu phản hồi lệnh', 'Ghép req_id, tính độ trễ, hiện toast ✅/❌'],
    ['GET /sim3d', 'Phục vụ trang mô phỏng 3D'],
    ['Tab "Thùng ảo kiểu cũ"', 'Đã tắt, giữ làm dự phòng']
  ], [3.5, 6.5], 'Các node chính trong flow v2'));
  add(H2('3.11. Thiết kế mô phỏng 3D'));
  add(await IMG('02_So_Do/H13_kien_truc_mo_phong_3d.png', 'Kiến trúc mô-đun của mô phỏng 3D', 560));
  add(P('Logic một thùng (`bin_sim.js`) dùng **cùng tham số và thuật toán với firmware**: đóng nắp sau 3 s không có người, chỉ đo mức rác khi nắp đã đóng yên 1 s, công thức % đầy từ khoảng cách (40 cm = 0 %, 5 cm = 100 %), cảnh báo trễ 90/80 %, heartbeat 10 s, gửi ngay khi thay đổi (tối đa 1 gói/giây). Phần vẽ (`scene.js`) chỉ hiển thị trạng thái. Mỗi thùng có MQTT client riêng với Last Will riêng, nên "Simulate Offline" (ngắt socket đột ngột) khiến broker phát Last Will giống như ESP32 mất điện.', { indent: true }));
  add(await IMG('02_So_Do/H12_sequence_mo_phong_3d.png', 'Sequence: thao tác Add Trash trên mô phỏng 3D tới Dashboard', 600));

  // ======================= CHƯƠNG 4 =======================
  add(H1('CHƯƠNG 4. TRIỂN KHAI'));
  add(H2('4.1. Môi trường và công cụ'));
  add(TABLE([
    ['Công cụ', 'Phiên bản / ghi chú', 'Dùng để'],
    ['Windows 10/11 + Node.js', 'Node.js LTS (laptop nhóm có v24)', 'Chạy Node-RED, broker cục bộ'],
    ['Node-RED', '5.0.9 (đã cài trên laptop nhóm)', 'Middleware + Dashboard'],
    ['node-red-dashboard', 'Dashboard 1 (ui_*)', 'Giao diện /ui'],
    ['Arduino IDE hoặc PlatformIO', 'ESP32Servo, PubSubClient', 'Biên dịch, nạp firmware'],
    ['Wokwi', 'wokwi.com hoặc Wokwi for VS Code', 'Mô phỏng phần cứng'],
    ['HiveMQ Cloud', 'Gói miễn phí, TLS 8883 / WSS 8884', 'Broker chính'],
    ['MQTTX', '—', 'Kiểm tra topic'],
    ['Three.js', 'r160, nạp từ cdn.jsdelivr.net', 'Đồ họa 3D'],
    ['Trình duyệt Chrome/Edge', '—', 'Mô phỏng 3D, Dashboard']
  ], [3, 3.5, 3.5], 'Môi trường triển khai'));
  add(H2('4.2. Firmware ESP32 v4'));
  add(P('Firmware v4 phát triển tiếp từ v3 (đã viết lại từ file gốc `smartbin_node (2).ino`), giữ nguyên toàn bộ phần đọc cảm biến, lọc, cảnh báo và kết nối; bổ sung:', { indent: true }));
  add(B('Quy ước mã thùng và nguồn dữ liệu: `RUN_ON_WOKWI` chọn BIN_WOKWI_001/"wokwi" hoặc BIN_REAL_001/"esp32".'));
  add(B('Trường `source`, `simulated` trong telemetry.'));
  add(B('Xử lý lệnh JSON `{"cmd","req_id"}` (vẫn nhận "ping" dạng cũ) và gửi `response`.'));
  add(B('`open_lid` giữ nắp mở 10 s; `close_lid` **từ chối khi còn tay trước cảm biến** (an toàn).'));
  add(P('Logic thuần C++ nằm trong `smartbin_logic.h` (không phụ thuộc Arduino) nên kiểm thử được bằng g++ trên máy tính. Thông tin bí mật nằm trong `secrets.h` (đã có `secrets.example.h` mẫu, `.gitignore`).', { indent: true }));
  add(CODE(`// config.h (trích)
#define RUN_ON_WOKWI 1           // 1 = Wokwi | 0 = ESP32 thật
#define HAND_DIST_CM 20.0f       // <= 20 cm: có tay
#define LID_HOLD_MS 3000         // hết tay 3 s -> đóng nắp
#define REMOTE_OPEN_MS 10000     // lệnh open_lid giữ mở 10 s
#define LEVEL_EMPTY_CM 40.0f     // 0 %
#define LEVEL_FULL_CM 5.0f       // 100 %
#define WARN_ON_PERCENT 90
#define WARN_OFF_PERCENT 80
#define TELEMETRY_MS 10000`));
  add(P(''));
  add(H2('4.3. Wokwi'));
  add(P('Thư mục `03_Firmware_ESP32/ArduinoIDE_Wokwi/smartbin_node` chứa `smartbin_node.ino`, các file .h, `diagram.json` (ESP32, 2 HC-SR04, servo, buzzer, LED + điện trở) và `libraries.txt`. Tạo project ESP32 mới trên wokwi.com, chép các file vào, điền `secrets.h` (giữ Wi-Fi "Wokwi-GUEST"), bấm chạy. Kéo thanh distance của HC-SR04 #1 xuống ≤ 20 cm để mở nắp; HC-SR04 #2 = 8,5 cm tương ứng 90 %.', { indent: true }));
  add(P('**Lưu ý trung thực:** trong đợt này nhóm chưa chạy Wokwi với firmware v4 và chưa kiểm tra kết nối từ Wokwi tới HiveMQ Cloud (TC24 – Not Tested). Wokwi-GUEST có Internet nên về nguyên tắc kết nối được cổng 8883; nếu TLS lỗi, dùng env `bin_real_001_insecure` (bỏ kiểm tra chứng chỉ) chỉ để khoanh vùng lỗi. Phương án demo thay thế khi Wokwi không kết nối được: dùng mô phỏng 3D để chứng minh luồng MQTT, Wokwi chỉ để chứng minh logic phần cứng qua Serial Monitor.', { indent: true }));
  add(H2('4.4. HiveMQ Cloud và MQTTX'));
  add(N('Đăng nhập console.hivemq.cloud → tạo cluster Serverless (miễn phí) → ghi lại Cluster URL.'));
  add(N('Access Management → tạo 3 tài khoản: thiết bị (ESP32), dashboard (Node-RED), sim3d (trình duyệt).'));
  add(N('MQTTX: Host = mqtts://<Cluster URL>, Port 8883, SSL/TLS bật, username/password → subscribe `smartbin/#`.'));
  add(H2('4.5. Node-RED và Dashboard'));
  add(P('Flow được sinh tự động từ mã nguồn bằng `04_Dashboard_NodeRED/build/build_flows.js` (ghép các file `functions/*.js` và trang 3D), có kiểm tra id trùng, dây nối, số output và cú pháp. Kết quả là hai file: `flows_smartbin.json` (HiveMQ Cloud) và `flows_smartbin_local.json` (broker cục bộ). Trên laptop nhóm, flow v2 đã được nạp vào Node-RED 5.0.9; các node MQTT ở trạng thái "connected" với broker cục bộ.', { indent: true }));
  add(await IMG('11_Kiem_Thu_Tu_Dong/ket_qua/RT05_node_red_editor_flow_v2.jpg', 'Flow Node-RED v2 trên laptop nhóm (các node MQTT "connected")', 600));
  add(H2('4.6. Mô phỏng 3D'));
  add(P('Mã nguồn ở `09_Mo_Phong_3D/src` (5 file), `build.mjs` ghép thành một file `index.html`. Có ba cách mở: (1) `http://127.0.0.1:1880/sim3d` từ Node-RED; (2) `http://127.0.0.1:8083/` từ broker cục bộ; (3) mở trực tiếp file. Trình duyệt cần Internet để tải Three.js từ CDN; nếu không tải được, trang vẫn chạy đủ logic và MQTT, chỉ không vẽ hình.', { indent: true }));
  add(P('Client MQTT trong trình duyệt do nhóm tự viết (`mqtt_ws_client.js`, MQTT 3.1.1 qua WebSocket: CONNECT có Last Will và tài khoản, PUBLISH QoS 0/1, SUBSCRIBE, PINGREQ) để không phụ thuộc thư viện ngoài và để giải thích được từng gói tin khi bảo vệ. Trang chặn cấu hình sai cổng 8883 (MQTT TCP) và nhắc dùng 8884.', { indent: true }));
  add(await IMG('11_Kiem_Thu_Tu_Dong/ket_qua/RT01_mo_phong_3D_tren_may_that.jpg', 'Mô phỏng 3D chạy trên laptop nhóm: BIN001 mở nắp khi có người, BIN002 đầy 95 % (LED đỏ)', 600));
  add(H2('4.7. Broker cục bộ dự phòng'));
  add(P('`10_Cong_Cu/mini_broker.js` là MQTT broker tối giản (không cần cài thư viện) hỗ trợ TCP 1883, WebSocket 8083, QoS 0/1, retained, Last Will, wildcard; đồng thời phục vụ trang 3D tại `http://127.0.0.1:8083/`. Chỉ dùng trong mạng nội bộ khi demo (không mật khẩu, không TLS). Chạy bằng `chay_broker_cuc_bo.bat`.', { indent: true }));
  add(H2('4.8. Kết nối các thành phần và hướng dẫn triển khai'));
  add(TABLE([
    ['Bước', 'Chế độ HiveMQ Cloud (chính thức)', 'Chế độ cục bộ (dự phòng)'],
    ['1', 'Tạo cluster + 3 tài khoản', 'Chạy chay_broker_cuc_bo.bat'],
    ['2', 'Node-RED: import flows_smartbin.json, nhập Cluster URL + tài khoản dashboard, Deploy', 'Node-RED: import flows_smartbin_local.json, Deploy'],
    ['3', 'Mở http://127.0.0.1:1880/sim3d → chọn "HiveMQ Cloud", nhập URL wss://<cluster>:8884/mqtt + tài khoản sim3d → Kết nối', 'Mở http://127.0.0.1:8083/ → URL ws://127.0.0.1:8083/mqtt → Kết nối'],
    ['4', 'ESP32/Wokwi: điền secrets.h, nạp/chạy', 'ESP32 thật trong cùng mạng LAN: MQTT_BROKER = IP laptop, cổng 1883, USE TLS = 0 (cần sửa firmware – chưa làm)'],
    ['5', 'Mở http://127.0.0.1:1880/ui', 'Mở http://127.0.0.1:1880/ui']
  ], [0.8, 4.6, 4.6], 'Các bước triển khai'));

  // ======================= CHƯƠNG 5 =======================
  add(H1('CHƯƠNG 5. KIỂM THỬ VÀ ĐÁNH GIÁ'));
  add(H2('5.1. Kế hoạch kiểm thử'));
  add(TABLE([
    ['Cấp', 'Cách làm', 'Kết quả'],
    ['Đơn vị – firmware', 'g++ biên dịch smartbin_logic.h + test_logic_native.cpp (công thức %, lọc, trễ cảnh báo, nắp, lệnh từ xa, JSON)', '56/56 PASS'],
    ['Biên dịch firmware', 'Biên dịch smartbin_node.ino trên máy tính với thư viện Arduino giả lập (stub) để bắt lỗi cú pháp/kiểu', 'Đạt cả 2 cấu hình (Wokwi / ESP32). Chưa biên dịch bằng toolchain ESP32 thật'],
    ['Đơn vị – Node-RED', 'node test/test_functions.js chạy mã các Function node', '39/39 PASS'],
    ['Tích hợp tự động', 'e2e_local_test.mjs: trang 3D trong Chromium ↔ mini_broker ↔ mã Function lấy từ flows_smartbin.json', `${e2e.results.filter(r => r.ok).length}/${e2e.results.length} PASS`],
    ['Thủ công trên laptop', 'Node-RED 5.0.9 thật + mini_broker + mô phỏng 3D có Three.js', '5 ảnh RT01–RT05'],
    ['Phần cứng / HiveMQ', 'ESP32 thật, Wokwi, HiveMQ Cloud, MQTTX', 'Not Tested']
  ], [2.2, 5.3, 2.5], 'Các cấp kiểm thử'));
  add(H2('5.2. Test cases'));
  add(P('Bảng dưới đây ghi kết quả thực tế. Những trường hợp chưa chạy được ghi **Not Tested**, không suy đoán kết quả.'));
  add(TABLE([['ID', 'Mục tiêu', 'Các bước', 'Expected', 'Actual', 'Status'],
    ...tc.map(r => [r.id, r.muc_tieu, r.cac_buoc, r.expected, r.actual, r.status])], [0.9, 2, 2, 2, 3.2, 1.2], 'Test cases end-to-end', { size: 18, zebra: true }));
  add(H2('5.3. Kết quả kiểm thử tích hợp tự động'));
  add(TABLE([['ID', 'Kịch bản', 'Kết quả đo được', ''],
    ...e2e.results.map(r => [r.id, r.name, String(r.actual || ''), r.ok ? 'PASS' : 'FAIL'])], [1.1, 4.3, 3.6, 1], `Kết quả e2e_local_test.mjs (chạy ${e2e.run_at.slice(0, 10)})`, { size: 18 }));
  add(H2('5.4. Hình ảnh kiểm thử trên laptop nhóm'));
  add(await IMG('11_Kiem_Thu_Tu_Dong/ket_qua/RT02_dashboard_nhan_du_lieu_3D.jpg', 'RT02 – Dashboard trên Node-RED thật nhận dữ liệu 3 thùng 3D, BIN002 cần thu gom', 600));
  add(await IMG('11_Kiem_Thu_Tu_Dong/ket_qua/RT03_dashboard_gui_lenh_open_lid.jpg', 'RT03 – Gửi lệnh "Mở nắp" tới BIN003, phản hồi OK sau 32 ms', 600));
  add(await IMG('11_Kiem_Thu_Tu_Dong/ket_qua/RT04_dashboard_LWT_va_ping.jpg', 'RT04 – BIN001 "Mất kết nối (LWT)", Ping tất cả: 2 thùng online trả lời', 600));
  add(H2('5.5. Đánh giá'));
  add(B('Luồng dữ liệu **3D → MQTT → Node-RED → Dashboard** và chiều ngược **Dashboard → MQTT → 3D** đã chạy thật trên laptop nhóm với broker cục bộ.'));
  add(B('Logic firmware đã được kiểm thử đơn vị đầy đủ; cùng logic được dùng trong mô phỏng 3D nên hành vi hai bên nhất quán.'));
  add(B('Độ trễ lệnh 17–32 ms khi tab mô phỏng hiển thị; 231–327 ms khi tab 3D chạy nền (trình duyệt giảm tần suất xử lý tab ẩn). Khi demo nên để cửa sổ 3D và Dashboard cạnh nhau.'));
  add(H2('5.6. Hạn chế và chức năng chưa hoàn thành'));
  add(TABLE([
    ['Hạng mục', 'Tình trạng'],
    ['Chạy firmware trên ESP32 thật (servo, LED, buzzer, HC-SR04)', 'Chưa kiểm thử'],
    ['Chạy firmware v4 trên Wokwi', 'Chưa kiểm thử'],
    ['Kết nối HiveMQ Cloud (Node-RED, 3D qua WSS 8884, ESP32 qua 8883)', 'Chưa kiểm thử – cần tài khoản của nhóm'],
    ['Biên dịch bằng toolchain ESP32 (Arduino/PlatformIO)', 'Chưa thực hiện; mới kiểm tra cú pháp với thư viện giả lập'],
    ['ESP32 thật kết nối broker cục bộ (không TLS)', 'Chưa hỗ trợ trong firmware (cần thêm cấu hình cổng 1883 không TLS)'],
    ['Lưu lịch sử, biểu đồ theo thời gian', 'Ngoài phạm vi'],
    ['Phân quyền tài khoản trên broker theo topic', 'Chưa cấu hình']
  ], [6, 4], 'Hạn chế hiện tại'));

  // ======================= CHƯƠNG 6 =======================
  add(H1('CHƯƠNG 6. KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN'));
  add(H2('6.1. Kết quả đạt được'));
  add(B('Firmware ESP32 v4: mở/đóng nắp tự động, đo % đầy, cảnh báo có trễ, MQTT/TLS, Last Will, nhận lệnh và phản hồi; 56 test logic đạt.'));
  add(B('Mô phỏng 3D ba thùng với luồng MQTT thật, mỗi thùng một client, có digital twin cho thiết bị thật.'));
  add(B('Node-RED v2: giám sát nhiều thùng, 6 KPI, cần thu gom, mất kết nối (LWT + quá hạn 30 s), lệnh 2 chiều, phục vụ trang 3D.'));
  add(B('Broker cục bộ dự phòng, bộ kiểm thử tự động 20 kịch bản, kiểm thử trên laptop nhóm.'));
  add(H2('6.2. Mức độ hoàn thành'));
  add(TABLE([
    ['Mục tiêu', 'Mức độ'],
    ['Mở/đóng nắp, đo mức đầy, cảnh báo', 'Hoàn thành trên mô phỏng 3D và logic firmware; chưa xác nhận trên phần cứng'],
    ['Truyền MQTT, mất kết nối', 'Hoàn thành với broker cục bộ; HiveMQ Cloud chưa kiểm thử'],
    ['Dashboard nhiều thùng, cần thu gom, lệnh', 'Hoàn thành, đã chạy trên Node-RED thật'],
    ['Mô phỏng 3D tích hợp MQTT', 'Hoàn thành, đã chạy trên laptop nhóm']
  ], [4, 6], 'Mức độ hoàn thành mục tiêu'));
  add(H2('6.3. Hướng phát triển'));
  add(B('Kiểm thử trên ESP32 thật và Wokwi với HiveMQ Cloud; chụp bổ sung hình ảnh vào Chương 5.'));
  add(B('Lưu lịch sử mức đầy (InfluxDB/SQLite), dự đoán thời điểm đầy để lập lịch thu gom.'));
  add(B('Gửi cảnh báo qua Telegram/Zalo; bản đồ vị trí thùng.'));
  add(B('Pin + chế độ ngủ sâu cho ESP32, cảm biến ToF thay HC-SR04.'));

  // ======================= PHỤ LỤC =======================
  add(H1('TÀI LIỆU THAM KHẢO'));
  ['OASIS, "MQTT Version 3.1.1", 2014. https://docs.oasis-open.org/mqtt/mqtt/v3.1.1/mqtt-v3.1.1.html',
   'Espressif Systems, "ESP32 Series Datasheet". https://www.espressif.com/en/support/documents/technical-documents',
   'HiveMQ, "HiveMQ Cloud Documentation". https://docs.hivemq.com/hivemq-cloud/',
   'OpenJS Foundation, "Node-RED Documentation". https://nodered.org/docs/',
   'node-red-dashboard. https://flows.nodered.org/node/node-red-dashboard',
   'three.js, "Documentation". https://threejs.org/docs/',
   'Wokwi, "Wokwi Docs". https://docs.wokwi.com/',
   'N. O\'Leary, "Arduino Client for MQTT (PubSubClient)". https://pubsubclient.knolleary.net/',
   'ESP32Servo library. https://github.com/madhephaestus/ESP32Servo',
   'MQTTX. https://mqttx.app/'].forEach((t, i) => add(P(`[${i + 1}] ${t}`, { align: D.AlignmentType.LEFT })));

  add(H1('PHỤ LỤC A. TRÍCH ĐOẠN MÃ NGUỒN'));
  add(P('Mã nguồn đầy đủ nằm trong thư mục dự án; dưới đây là các đoạn chính.'));
  add(H3('A.1. Xử lý lệnh trên ESP32 (smartbin_node.ino)'));
  add(CODE(`if (strcmp(cmd, "ping") == 0) {
  publishTelemetry("ping");
  publishResponse(cmd, reqId, true, "pong");
} else if (strcmp(cmd, "open_lid") == 0) {
  applyLidEvent(lid.remoteOpen(now, REMOTE_OPEN_MS), "REMOTE OPEN (10 s)");
  publishResponse(cmd, reqId, true, "nap mo 10 s");
} else if (strcmp(cmd, "close_lid") == 0) {
  if (lid.remoteClose(hand.present, now)) publishResponse(cmd, reqId, true, "nap da dong");
  else publishResponse(cmd, reqId, false, "co tay truoc cam bien - khong dong");
}`));
  add(H3('A.2. Logic thùng trong mô phỏng 3D (bin_sim.js)'));
  add(CODE(`if (this.hand) { this.lastHandMs = now; this._openLid(now, 'có người'); }
else if (this.lidOpen && !this.remoteHold && now - this.lastHandMs >= CFG.LID_HOLD_MS)
  this._closeLid(now, 'hết người 3 s');
if (!this.lidOpen && now - this.lidChangedMs >= CFG.LEVEL_SETTLE_MS && this.sensorOk) {
  this.distanceCm = fillToDistance(this.actualFill);
  this.measuredFill = computeFillPercent(this.distanceCm);
  if (!this.warning && this.measuredFill >= 90) this.warning = true;
  else if (this.warning && this.measuredFill < 80) this.warning = false;
}`));
  add(H3('A.3. Mỗi thùng 3D một MQTT client có Last Will (network.js)'));
  add(CODE(`new MqttWsClient({
  url, username, password, clientId: 'sim3d-BIN001-xxxx', keepalive: 15,
  will: { topic: 'smartbin/BIN001/availability', payload: 'offline', qos: 1, retain: true },
  onConnect: () => { publish('…/availability', 'online', {qos:1, retain:true}); subscribe('…/cmd', 1); }
});`));
  add(H1('PHỤ LỤC B. SƠ ĐỒ VÀ KIỂM THỬ'));
  add(P('Toàn bộ sơ đồ (PNG/SVG và mã nguồn Mermaid) ở thư mục `02_So_Do`. Bảng test case dạng Excel và Markdown ở `05_Kiem_Thu`. Kết quả kiểm thử tự động (JSON) và ảnh chụp ở `11_Kiem_Thu_Tu_Dong/ket_qua`.'));
  add(await IMG('11_Kiem_Thu_Tu_Dong/ket_qua/E2E_mo_phong_3D_khi_kiem_thu.png', 'Trang mô phỏng trong lần kiểm thử tự động (không có Three.js nên không vẽ hình; BIN001 đang mất kết nối)', 600));
  add(H1('PHỤ LỤC C. PHÂN CÔNG CÔNG VIỆC'));
  add(P('Bảng đề xuất theo kế hoạch 10 tuần; nhóm điều chỉnh theo thực tế trước khi nộp.', { run: { italics: true } }));
  add(TABLE([
    ['Thành viên', 'Phụ trách chính', 'Phần thuyết trình'],
    ['Ngọc', 'Phân tích yêu cầu, Use Case, phần cứng, firmware ESP32, Wokwi', 'Bối cảnh, mục tiêu, phần cứng'],
    ['Quỳnh', 'MQTT, HiveMQ Cloud, Node-RED, Dashboard, kiểm thử', 'MQTT, Node-RED, Dashboard, kiểm thử'],
    ['Thịnh', 'Mô phỏng 3D, tích hợp end-to-end, báo cáo, slide, demo', 'Mô phỏng 3D, demo, kết luận']
  ], [2, 5, 3], 'Phân công công việc'));

  // ======================= PHẦN ĐẦU =======================
  const front = [];
  const f = (...x) => x.flat().forEach(i => front.push(i));
  f(center('TRƯỜNG ĐẠI HỌC …………………………… [điền tên trường]', { bold: true }),
    center('KHOA …………………………… [điền tên khoa]', { bold: true, after: 1400 }),
    center('BÁO CÁO ĐỒ ÁN MÔN HỌC', { bold: true, size: 30 }), center('INTERNET VẠN VẬT (IoT)', { bold: true, size: 30, after: 600 }),
    center('ĐỀ TÀI', { size: 26 }), center('SMART TRASH BIN – THÙNG RÁC THÔNG MINH', { bold: true, size: 40, color: '1F3A8A' }),
    center('Tự động mở nắp, giám sát mức đầy và cảnh báo khi cần thu gom', { italics: true, size: 26, after: 1200 }),
    center('Giảng viên hướng dẫn: …………………………………', { size: 26 }),
    center('Nhóm thực hiện:', { size: 26 }),
    center('Ngọc – MSSV ……………   Quỳnh – MSSV ……………   Thịnh – MSSV ……………', { size: 26, after: 1600 }),
    center('TP. Hồ Chí Minh, tháng 11 năm 2026', { italics: true }));
  f(BR(), H1n('MỤC LỤC'), new D.TableOfContents('Mục lục', { hyperlink: true, headingStyleRange: '1-2' }),
    P('(Trong Word: nhấp chuột phải vào mục lục → Update Field để cập nhật số trang.)', { run: { italics: true, size: 20 } }));
  f(BR(), H1n('DANH MỤC HÌNH'), ...figs.map((t, i) => P(`Hình ${i + 1}. ${t}`, { align: D.AlignmentType.LEFT })));
  f(BR(), H1n('DANH MỤC BẢNG'), ...tabs.map((t, i) => P(`Bảng ${i + 1}. ${t}`, { align: D.AlignmentType.LEFT })));
  f(BR(), H1n('DANH MỤC TỪ VIẾT TẮT'), TABLE([
    ['Từ viết tắt', 'Tiếng Anh', 'Ý nghĩa'],
    ['IoT', 'Internet of Things', 'Internet vạn vật'],
    ['MQTT', 'Message Queuing Telemetry Transport', 'Giao thức publish/subscribe'],
    ['QoS', 'Quality of Service', 'Mức đảm bảo gửi tin'],
    ['LWT', 'Last Will and Testament', 'Tin "di chúc" broker phát khi client mất kết nối'],
    ['TLS', 'Transport Layer Security', 'Mã hóa kênh truyền'],
    ['WSS', 'WebSocket Secure', 'WebSocket qua TLS'],
    ['GPIO', 'General Purpose Input/Output', 'Chân vào/ra đa dụng'],
    ['PWM', 'Pulse Width Modulation', 'Điều chế độ rộng xung'],
    ['JSON', 'JavaScript Object Notation', 'Định dạng dữ liệu'],
    ['UI', 'User Interface', 'Giao diện người dùng'],
    ['E2E', 'End-to-End', 'Kiểm thử xuyên suốt'],
    ['NTP', 'Network Time Protocol', 'Đồng bộ thời gian'],
    ['BOM', 'Bill of Materials', 'Danh sách linh kiện']
  ], [2, 4, 4]));

  const doc = new D.Document({
    creator: 'Nhóm Smart Trash Bin', title: 'Báo cáo đồ án Smart Trash Bin', styles, numbering, features: { updateFields: true },
    sections: [{ properties: { page }, footers: L.footer(), children: [...front, ...body] }]
  });
  await save(doc, '06_Bao_Cao/Bao_Cao_Do_An_Smart_Trash_Bin.docx');
})().catch(e => { console.error(e); process.exit(1); });
